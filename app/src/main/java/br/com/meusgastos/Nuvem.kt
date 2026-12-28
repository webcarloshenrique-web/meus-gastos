package br.com.meusgastos

import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/**
 * Conversa com o Firebase (login e banco de dados) direto pela internet, sem bibliotecas extras.
 * A chave abaixo só identifica o projeto: quem protege os dados é o login e as regras do Firestore.
 */
object NuvemConfig {
    var apiKey = "AIzaSyBxzrTV_uJRLie-o08qlFnVZ6bUxccAiwQ"
    var projeto = "meus-gastos-d9d8c"

    // Endereços (trocados só nos testes)
    var auth = "https://identitytoolkit.googleapis.com/v1"
    var token = "https://securetoken.googleapis.com/v1"
    var firestore = "https://firestore.googleapis.com/v1"

    val pronto: Boolean get() = apiKey.isNotBlank() && projeto.isNotBlank()
}

/** Erro do Firebase. [codigo] é o texto que ele devolve, ex.: "EMAIL_EXISTS". */
class NuvemErro(val http: Int, val codigo: String) : IOException("$http $codigo") {
    /** O login não vale mais (senha trocada, conta apagada): é preciso entrar de novo. */
    val loginInvalido: Boolean
        get() = codigo.startsWith("TOKEN_EXPIRED") || codigo.startsWith("INVALID_REFRESH_TOKEN") ||
            codigo.startsWith("USER_NOT_FOUND") || codigo.startsWith("USER_DISABLED")

    fun amigavel(): String = when {
        codigo.startsWith("EMAIL_EXISTS") -> "Já existe uma conta com esse e-mail. Toque em Entrar."
        codigo.startsWith("INVALID_LOGIN_CREDENTIALS") || codigo.startsWith("INVALID_PASSWORD") ||
            codigo.startsWith("EMAIL_NOT_FOUND") -> "E-mail ou senha incorretos."
        codigo.startsWith("WEAK_PASSWORD") -> "A senha precisa ter pelo menos 6 caracteres."
        codigo.startsWith("INVALID_EMAIL") -> "Esse e-mail não é válido."
        codigo.startsWith("TOO_MANY_ATTEMPTS") -> "Muitas tentativas. Espere alguns minutos."
        codigo.startsWith("OPERATION_NOT_ALLOWED") || codigo.startsWith("CONFIGURATION_NOT_FOUND") ->
            "Falta ativar o login por e-mail e senha no Firebase."
        loginInvalido -> "Entre de novo na sua conta."
        http == 403 -> "O Firebase recusou o acesso. Confira as regras do Firestore."
        http == 429 -> "Limite diário do Firebase atingido. Volta a funcionar amanhã."
        else -> "Erro do servidor ($http)."
    }
}

object Nuvem {
    data class Conta(val uid: String, val email: String, val refresh: String, val idToken: String, val expiraMs: Long)

    private fun chamar(url: String, corpo: String, tipo: String, token: String? = null): String {
        val c = URL(url).openConnection() as HttpURLConnection
        try {
            c.requestMethod = "POST"
            c.connectTimeout = 15_000
            c.readTimeout = 30_000
            c.doOutput = true
            c.setRequestProperty("Content-Type", tipo)
            if (token != null) c.setRequestProperty("Authorization", "Bearer $token")
            c.outputStream.use { it.write(corpo.toByteArray(Charsets.UTF_8)) }
            val code = c.responseCode
            val txt = (if (code in 200..299) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            if (code !in 200..299) throw NuvemErro(code, lerErro(txt))
            return txt
        } finally {
            c.disconnect()
        }
    }

    private fun lerErro(txt: String): String = try {
        val t = txt.trim()
        val o = if (t.startsWith("[")) JSONArray(t).getJSONObject(0) else JSONObject(t)
        o.getJSONObject("error").optString("message")
    } catch (_: Exception) {
        ""
    }

    private fun json(url: String, corpo: JSONObject, token: String? = null) =
        chamar(url, corpo.toString(), "application/json; charset=utf-8", token)

    // ---------- Login ----------

    fun entrar(email: String, senha: String, criar: Boolean): Conta {
        val op = if (criar) "signUp" else "signInWithPassword"
        val r = JSONObject(
            json(
                "${NuvemConfig.auth}/accounts:$op?key=${NuvemConfig.apiKey}",
                JSONObject().put("email", email).put("password", senha).put("returnSecureToken", true)
            )
        )
        return Conta(
            r.getString("localId"), r.optString("email", email), r.getString("refreshToken"), r.getString("idToken"),
            System.currentTimeMillis() + r.getString("expiresIn").toLong() * 1000,
        )
    }

    fun esqueciSenha(email: String) {
        json(
            "${NuvemConfig.auth}/accounts:sendOobCode?key=${NuvemConfig.apiKey}",
            JSONObject().put("requestType", "PASSWORD_RESET").put("email", email)
        )
    }

    fun renovar(c: Conta): Conta {
        val r = JSONObject(
            chamar(
                "${NuvemConfig.token}/token?key=${NuvemConfig.apiKey}",
                "grant_type=refresh_token&refresh_token=" + URLEncoder.encode(c.refresh, "UTF-8"),
                "application/x-www-form-urlencoded"
            )
        )
        return c.copy(
            refresh = r.getString("refresh_token"), idToken = r.getString("id_token"),
            expiraMs = System.currentTimeMillis() + r.getString("expires_in").toLong() * 1000,
        )
    }

    // ---------- Firestore ----------

    data class Doc(val id: String, val nome: String, val u: String, val dados: Map<String, Any?>)

    /** Uma gravação. mascara == null substitui o documento inteiro; senão só mexe nesses campos. */
    data class Gravacao(val id: String, val dados: Map<String, Any?>, val mascara: List<String>?)

    private fun raiz(uid: String) = "projects/${NuvemConfig.projeto}/databases/(default)/documents/users/$uid"

    /** Lê o que mudou depois de [desde] (horário do servidor; vazio = tudo), em páginas. */
    fun mudancas(uid: String, token: String, desde: String, cada: (List<Doc>) -> Unit) {
        var ultimo: Doc? = null
        while (true) {
            val u = JSONObject().put("fieldPath", "u")
            val nome = JSONObject().put("fieldPath", "__name__")
            val q = JSONObject()
                .put("from", JSONArray().put(JSONObject().put("collectionId", "itens")))
                .put(
                    "where", JSONObject().put(
                        "fieldFilter", JSONObject().put("field", u).put("op", "GREATER_THAN_OR_EQUAL")
                            .put("value", JSONObject().put("timestampValue", desde.ifBlank { "1970-01-01T00:00:00Z" }))
                    )
                )
                .put("orderBy", JSONArray().put(JSONObject().put("field", u)).put(JSONObject().put("field", nome)))
                .put("limit", PAGINA)
            ultimo?.let {
                q.put(
                    "startAt", JSONObject().put("before", false).put(
                        "values", JSONArray().put(JSONObject().put("timestampValue", it.u)).put(JSONObject().put("referenceValue", it.nome))
                    )
                )
            }
            val arr = JSONArray(json("${NuvemConfig.firestore}/${raiz(uid)}:runQuery", JSONObject().put("structuredQuery", q), token))
            val docs = ArrayList<Doc>()
            for (i in 0 until arr.length()) {
                val d = arr.getJSONObject(i).optJSONObject("document") ?: continue
                val campos = d.optJSONObject("fields") ?: JSONObject()
                val quando = campos.optJSONObject("u")?.optString("timestampValue") ?: continue
                val n = d.getString("name")
                docs.add(Doc(n.substringAfterLast('/'), n, quando, lerMapa(campos)))
            }
            if (docs.isNotEmpty()) cada(docs)
            if (docs.size < PAGINA) return
            ultimo = docs.last()
        }
    }

    /** Grava tudo de uma vez (até 500). O campo "u" recebe o horário do servidor. */
    fun gravar(uid: String, token: String, itens: List<Gravacao>) {
        if (itens.isEmpty()) return
        val writes = JSONArray()
        for (g in itens) {
            val campos = JSONObject()
            g.dados.forEach { (k, v) -> campos.put(k, valor(v)) }
            val w = JSONObject()
                .put("update", JSONObject().put("name", "${raiz(uid)}/itens/${g.id}").put("fields", campos))
                .put("updateTransforms", JSONArray().put(JSONObject().put("fieldPath", "u").put("setToServerValue", "REQUEST_TIME")))
            if (g.mascara != null) w.put("updateMask", JSONObject().put("fieldPaths", JSONArray(g.mascara)))
            writes.put(w)
        }
        json(
            "${NuvemConfig.firestore}/projects/${NuvemConfig.projeto}/databases/(default)/documents:commit",
            JSONObject().put("writes", writes), token
        )
    }

    private fun valor(v: Any?): JSONObject = when (v) {
        null -> JSONObject().put("nullValue", JSONObject.NULL)
        is Boolean -> JSONObject().put("booleanValue", v)
        is Int, is Long -> JSONObject().put("integerValue", v.toString())
        is Map<*, *> -> {
            val f = JSONObject()
            v.forEach { (k, x) -> f.put(k.toString(), valor(x)) }
            JSONObject().put("mapValue", JSONObject().put("fields", f))
        }
        is List<*> -> {
            val a = JSONArray()
            v.forEach { a.put(valor(it)) }
            JSONObject().put("arrayValue", JSONObject().put("values", a))
        }
        else -> JSONObject().put("stringValue", v.toString())
    }

    private fun lerMapa(f: JSONObject): Map<String, Any?> {
        val out = LinkedHashMap<String, Any?>()
        for (k in f.keys()) out[k] = ler(f.getJSONObject(k))
        return out
    }

    private fun ler(v: JSONObject): Any? = when {
        v.has("stringValue") -> v.getString("stringValue")
        v.has("integerValue") -> v.get("integerValue").toString().toLong()
        v.has("doubleValue") -> Math.round(v.getDouble("doubleValue"))
        v.has("booleanValue") -> v.getBoolean("booleanValue")
        v.has("timestampValue") -> v.getString("timestampValue")
        v.has("mapValue") -> lerMapa(v.getJSONObject("mapValue").optJSONObject("fields") ?: JSONObject())
        v.has("arrayValue") -> {
            val a = v.getJSONObject("arrayValue").optJSONArray("values") ?: JSONArray()
            (0 until a.length()).map { ler(a.getJSONObject(it)) }
        }
        else -> null
    }

    private const val PAGINA = 300
}
