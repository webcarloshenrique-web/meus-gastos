package br.com.meusgastos

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.os.Handler
import android.os.HandlerThread
import java.time.Instant
import java.util.Calendar
import java.util.TreeMap
import java.util.UUID

/**
 * Mantém o celular e o computador iguais.
 *
 * Cada gasto, entrada e gasto fixo tem um código na nuvem (tabela sync_ids) e a "foto" de como estava
 * na última sincronização. Comparar a foto com o banco mostra o que mudou aqui; o campo "u" da nuvem
 * mostra o que mudou lá. Se o mesmo item mudou nos dois lados, vale o do celular; apagar sempre vale.
 */
object Sync {
    private const val PREFS = "sync"
    private fun sp(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    // ---------- Conta ----------

    fun email(c: Context): String = sp(c).getString("email", "") ?: ""
    fun ligado(c: Context): Boolean = NuvemConfig.pronto && (sp(c).getString("entrada", "") ?: "").isNotBlank()
    fun ultima(c: Context): Long = sp(c).getLong("ultima", 0)
    fun erro(c: Context): String = sp(c).getString("erro", "") ?: ""

    private fun guardar(c: Context, k: Nuvem.Conta) {
        sp(c).edit().putString("uid", k.uid).putString("email", k.email)
            .putString("entrada", Cofre.fechar(k.refresh)).putString("passe", Cofre.fechar(k.idToken)).putLong("expira", k.expiraMs).commit()
    }

    /** Até a versão 1.25 a entrada ficava guardada sem criptografia e sem o código: apaga e pede para entrar de novo. */
    fun migrar(c: Context) {
        val s = sp(c)
        if (!s.contains("refresh") && !s.contains("token")) return
        s.edit().remove("refresh").remove("token").remove("expira")
            .putString("erro", NuvemErro(401, NuvemErro.SEM_CODIGO).amigavel()).commit()
    }

    /** Começa a sincronizar com a conta, depois de todos os passos da entrada (ver Acesso). */
    fun conectar(c: Context, k: Nuvem.Conta) = synchronized(this) {
        // Outra conta: esquece os códigos da anterior para enviar tudo de novo.
        if (sp(c).getString("uid", "") != k.uid) {
            Db.get(c).writableDatabase.execSQL("DELETE FROM sync_ids")
            sp(c).edit().remove("cursor").commit()
        }
        guardar(c, k)
        sp(c).edit().remove("erro").commit()
    }

    /** Para de sincronizar neste aparelho. Os gastos continuam aqui e na nuvem. */
    fun sair(c: Context) = synchronized(this) {
        sp(c).edit().remove("entrada").remove("passe").remove("expira").remove("erro").commit()
        Unit
    }

    private fun conta(c: Context): Nuvem.Conta {
        val s = sp(c)
        val k = Nuvem.Conta(
            s.getString("uid", "") ?: "", s.getString("email", "") ?: "", Cofre.abrir(s.getString("entrada", "") ?: ""),
            Cofre.abrir(s.getString("passe", "") ?: ""), s.getLong("expira", 0),
        )
        if (k.refresh.isBlank()) throw NuvemErro(401, "INVALID_REFRESH_TOKEN")
        if (k.idToken.isNotBlank() && k.expiraMs > System.currentTimeMillis() + 120_000) return k
        val nova = Nuvem.renovar(k)
        if (NuvemConfig.MFA && !nova.comCodigo) throw NuvemErro(401, NuvemErro.SEM_CODIGO)
        guardar(c, nova)
        return nova
    }

    // ---------- Quando sincronizar ----------

    private val fila by lazy { Handler(HandlerThread("sync").apply { start() }.looper) }
    private var tarefa: Runnable? = null

    /** Agenda uma sincronização (várias mudanças seguidas viram uma só). */
    fun pedir(ctx: Context, esperaMs: Long = 1500) {
        val c = ctx.applicationContext
        if (!ligado(c)) return
        synchronized(fila) {
            tarefa?.let { fila.removeCallbacks(it) }
            tarefa = Runnable { agora(c) }.also { fila.postDelayed(it, esperaMs) }
        }
    }

    /** Sincroniza já. Rode fora da tela principal. Retorna true se deu certo. */
    fun agora(ctx: Context): Boolean {
        if (!ligado(ctx)) return false
        return try {
            val mudou = rodar(ctx)
            sp(ctx).edit().putLong("ultima", System.currentTimeMillis()).remove("erro").commit()
            Bus.sincronizou(mudou)
            true
        } catch (e: Exception) {
            val msg = when {
                e is NuvemErro && e.loginInvalido -> { sair(ctx); e.amigavel() }
                e is NuvemErro -> e.amigavel()
                e is java.io.IOException -> "Sem internet. Sincroniza sozinho quando voltar."
                else -> "Não consegui sincronizar agora."
            }
            sp(ctx).edit().putString("erro", msg).commit()
            Bus.sincronizou(false)
            false
        }
    }

    // ---------- Sincronização ----------

    private class Item(val tipo: String, val lid: Long, val sid: String, val doc: Map<String, Any?>)

    private fun rodar(ctx: Context): Boolean = synchronized(this) {
        val db = Db.get(ctx)
        val w = db.writableDatabase
        val k = conta(ctx)
        val s = sp(ctx)
        val cursor = s.getString("cursor", "") ?: ""
        val primeira = cursor.isBlank()
        var mudou = false
        var maisNovo = cursor
        // Volta 5 minutos: garante que nada gravado ao mesmo tempo fique para trás (reler não faz mal).
        val desde = if (primeira) "" else Instant.parse(cursor).minusSeconds(300).toString()

        // 1) Traz da nuvem
        val chegou = ArrayList<Nuvem.Doc>()
        Nuvem.mudancas(k.uid, k.idToken, desde) { pagina ->
            chegou.addAll(pagina)
            for (d in pagina) if (maisNovo.isBlank() || Instant.parse(d.u) > Instant.parse(maisNovo)) maisNovo = d.u
        }
        tx(w) {
            if (primeira) adotar(db, w, chegou)
            darCodigos(db, w)
            val locais = HashMap<String, Item>()
            itens(db, w).forEach { locais[it.sid] = it }
            val fotos = fotos(w)
            // Fixos primeiro: os gastos apontam para eles.
            val aplicados = HashSet<String>()
            for (d in chegou.sortedBy { if (it.dados["t"] == "f") 0 else 1 }) {
                if (d.id == "cfg") { if (aplicarCfg(ctx, db, w, d.dados, primeira)) mudou = true; continue }
                if (visto(w, d)) continue
                if (aplicar(w, d, locais[d.id], fotos[d.id])) { mudou = true; aplicados.add(d.id) }
            }
            // A foto é a do que ficou gravado aqui, para não devolver à nuvem o que acabou de chegar.
            if (aplicados.isNotEmpty()) itens(db, w).forEach { if (it.sid in aplicados) salvarFoto(w, it.sid, foto(it.doc)) }
        }

        // 2) Envia o que mudou aqui
        val enviar = ArrayList<Pair<Nuvem.Gravacao, () -> Unit>>()
        tx(w) { darCodigos(db, w) }
        val fotos = fotos(w)
        val vivos = HashSet<String>()
        for (i in itens(db, w)) {
            vivos.add(i.sid)
            val foto = foto(i.doc)
            if (fotos[i.sid] == foto) continue
            enviar.add(Nuvem.Gravacao(i.sid, i.doc, CAMPOS.getValue(i.tipo)) to { salvarFoto(w, i.sid, foto) })
        }
        for (sid in fotos.keys - vivos) {
            // Só avisa a nuvem se ela chegou a conhecer o item.
            if (fotos[sid].isNullOrEmpty()) apagarCodigo(w, sid)
            else enviar.add(Nuvem.Gravacao(sid, mapOf("t" to "x", "del" to true), null) to { apagarCodigo(w, sid) })
        }
        val cfg = cfgLocal(ctx, db)
        val fotoCfg = foto(cfg)
        if (s.getString("cfg", "") != fotoCfg) {
            enviar.add(Nuvem.Gravacao("cfg", cfg, cfg.keys.toList()) to { s.edit().putString("cfg", fotoCfg).commit(); Unit })
        }
        for (lote in enviar.chunked(200)) {
            Nuvem.gravar(k.uid, k.idToken, lote.map { it.first })
            tx(w) { lote.forEach { it.second() } }
        }
        w.execSQL("DELETE FROM sync_ids WHERE tipo = 'p' AND lid NOT IN (SELECT plan_id FROM expenses)")
        s.edit().putString("cursor", maisNovo).commit()
        mudou
    }

    private inline fun tx(w: SQLiteDatabase, f: () -> Unit) {
        w.beginTransaction()
        try { f(); w.setTransactionSuccessful() } finally { w.endTransaction() }
    }

    // ---------- Códigos e fotos ----------

    private fun novo(p: String) = p + UUID.randomUUID().toString().replace("-", "").take(18)

    private fun ligar(w: SQLiteDatabase, tipo: String, lid: Long, sid: String, foto: String = "") =
        w.execSQL("INSERT OR REPLACE INTO sync_ids (tipo, lid, sid, foto) VALUES (?, ?, ?, ?)", arrayOf<Any>(tipo, lid, sid, foto))

    private fun salvarFoto(w: SQLiteDatabase, sid: String, foto: String) =
        w.execSQL("UPDATE sync_ids SET foto = ? WHERE sid = ?", arrayOf<Any>(foto, sid))

    private fun apagarCodigo(w: SQLiteDatabase, sid: String) =
        w.execSQL("DELETE FROM sync_ids WHERE sid = ?", arrayOf<Any>(sid))

    private fun codigos(w: SQLiteDatabase, tipo: String): HashMap<Long, String> {
        val out = HashMap<Long, String>()
        w.rawQuery("SELECT lid, sid FROM sync_ids WHERE tipo = ?", arrayOf(tipo)).use { while (it.moveToNext()) out[it.getLong(0)] = it.getString(1) }
        return out
    }

    /** Última versão sincronizada de cada item (menos os planos de parcelas). */
    private fun fotos(w: SQLiteDatabase): HashMap<String, String> {
        val out = HashMap<String, String>()
        w.rawQuery("SELECT sid, foto FROM sync_ids WHERE tipo <> 'p'", null).use { while (it.moveToNext()) out[it.getString(0)] = it.getString(1) }
        return out
    }

    /** Dá um código na nuvem para o que ainda não tem. */
    private fun darCodigos(db: Db, w: SQLiteDatabase) {
        val f = codigos(w, "f")
        for (r in db.recurring()) if (r.id !in f) novo("f").let { f[r.id] = it; ligar(w, "f", r.id, it) }
        val e = codigos(w, "e")
        for (i in db.allIncomes()) if (i.id !in e) ligar(w, "e", i.id, novo("e"))
        val g = codigos(w, "g")
        val usados = g.values.toHashSet()
        val p = codigos(w, "p")
        for (x in db.all()) {
            if (x.planId > 0 && x.planId !in p) novo("p").let { p[x.planId] = it; ligar(w, "p", x.planId, it) }
            if (x.id in g) continue
            // Lançamento de gasto fixo: mesmo código que o computador usaria, para nunca duplicar.
            val fx = f[x.fixedId]?.let { "fx_${it}_${Recorrentes.ym(x.dateMs)}" }
            val sid = if (fx != null && usados.add(fx)) fx else novo("g")
            ligar(w, "g", x.id, sid)
        }
    }

    // ---------- Formato (igual ao do app do computador) ----------

    private val CAMPOS = mapOf(
        "g" to listOf("t", "id", "v", "n", "c", "d", "h", "pay", "card", "plan", "pn", "pt", "fx", "src"),
        "e" to listOf("t", "id", "v", "n", "k", "d", "ref", "src"),
        "f" to listOf("t", "id", "v", "n", "c", "day", "pay", "on", "start", "last", "src"),
    )

    private fun foto(m: Map<String, Any?>): String = m.toString()

    private fun d2(n: Int) = n.toString().padStart(2, '0')
    private fun dia(ms: Long): String {
        val c = Calendar.getInstance().apply { timeInMillis = ms }
        return "${c.get(Calendar.YEAR)}-${d2(c.get(Calendar.MONTH) + 1)}-${d2(c.get(Calendar.DAY_OF_MONTH))}"
    }
    private fun hora(ms: Long): String {
        val c = Calendar.getInstance().apply { timeInMillis = ms }
        return "${d2(c.get(Calendar.HOUR_OF_DAY))}:${d2(c.get(Calendar.MINUTE))}"
    }

    private fun ms(d: String, h: String): Long? {
        val p = d.split("-").map { it.toIntOrNull() ?: return null }
        if (p.size != 3) return null
        val t = h.split(":").mapNotNull { it.toIntOrNull() }
        val c = Calendar.getInstance()
        c.set(p[0], p[1] - 1, p[2], t.getOrElse(0) { 12 }, t.getOrElse(1) { 0 }, 0)
        c.set(Calendar.MILLISECOND, 0)
        return c.timeInMillis
    }

    private fun itens(db: Db, w: SQLiteDatabase): List<Item> {
        val g = codigos(w, "g"); val e = codigos(w, "e"); val f = codigos(w, "f"); val p = codigos(w, "p")
        val out = ArrayList<Item>()
        val origem = HashMap<Long, String>()
        w.rawQuery("SELECT id, source FROM recurring", null).use { while (it.moveToNext()) origem[it.getLong(0)] = it.getString(1) }
        for (r in db.recurring()) f[r.id]?.let { sid ->
            out.add(Item("f", r.id, sid, linkedMapOf(
                "t" to "f", "id" to sid, "v" to r.cents, "n" to r.merchant, "c" to r.category, "day" to r.day, "pay" to r.pay,
                "on" to r.active, "start" to dia(r.startMs), "last" to r.lastYm, "src" to (origem[r.id] ?: "manual"),
            )))
        }
        for (x in db.all()) g[x.id]?.let { sid ->
            val m = linkedMapOf<String, Any?>(
                "t" to "g", "id" to sid, "v" to x.cents, "n" to x.merchant, "c" to x.category, "d" to dia(x.dateMs), "h" to hora(x.dateMs),
                "pay" to x.pay, "card" to x.card,
            )
            if (x.planId > 0) { m["plan"] = p[x.planId]; m["pn"] = x.instNum; m["pt"] = x.instTotal }
            f[x.fixedId]?.let { m["fx"] = it }
            m["src"] = x.source
            out.add(Item("g", x.id, sid, m))
        }
        for (i in db.allIncomes()) e[i.id]?.let { sid ->
            out.add(Item("e", i.id, sid, linkedMapOf(
                "t" to "e", "id" to sid, "v" to i.cents, "n" to i.desc, "k" to i.kind, "d" to dia(i.dateMs), "ref" to i.compYm, "src" to i.source,
            )))
        }
        return out
    }

    private fun Map<String, Any?>.txt(k: String) = this[k] as? String ?: ""
    private fun Map<String, Any?>.num(k: String) = this[k] as? Long ?: 0L

    /** Primeira vez neste aparelho: liga o que já existe aqui ao que já está na nuvem, para não duplicar. */
    private fun adotar(db: Db, w: SQLiteDatabase, docs: List<Nuvem.Doc>) {
        val livres = HashMap<String, ArrayDeque<Pair<String, Long>>>()
        fun por(chave: String, tipo: String, id: Long) { livres.getOrPut(chave) { ArrayDeque() }.add(tipo to id) }
        val temG = codigos(w, "g"); val temE = codigos(w, "e"); val temF = codigos(w, "f")
        db.all().forEach { if (it.id !in temG) por("g|${it.cents}|${it.merchant}|${dia(it.dateMs)}|${it.instNum}", "g", it.id) }
        db.allIncomes().forEach { if (it.id !in temE) por("e|${it.cents}|${it.desc}|${dia(it.dateMs)}", "e", it.id) }
        db.recurring().forEach { if (it.id !in temF) por("f|${it.cents}|${it.merchant}", "f", it.id) }
        val ja = (temG.values + temE.values + temF.values).toHashSet()
        val planos = codigos(w, "p")
        val planoDe = db.all().associate { it.id to it.planId }
        for (d in docs) {
            if (d.id in ja) continue
            val m = d.dados
            val chave = when (m["t"]) {
                "g" -> "g|${m.num("v")}|${m.txt("n")}|${m.txt("d")}|${m.num("pn")}"
                "e" -> "e|${m.num("v")}|${m.txt("n")}|${m.txt("d")}"
                "f" -> "f|${m.num("v")}|${m.txt("n")}"
                else -> continue
            }
            val (tipo, id) = livres[chave]?.removeFirstOrNull() ?: continue
            ligar(w, tipo, id, d.id)
            val pl = planoDe[id] ?: 0
            if (tipo == "g" && pl > 0 && m.txt("plan").isNotBlank() && pl !in planos && m.txt("plan") !in planos.values) {
                planos[pl] = m.txt("plan"); ligar(w, "p", pl, m.txt("plan"))
            }
        }
    }

    /** Aplica aqui um item vindo da nuvem. Retorna true se mudou algo no celular. */
    private fun aplicar(w: SQLiteDatabase, d: Nuvem.Doc, local: Item?, foto: String?): Boolean {
        val m = d.dados
        if (m["del"] == true) {
            if (local == null) { apagarCodigo(w, d.id); return false }
            val tabela = when (local.tipo) { "g" -> "expenses"; "e" -> "incomes"; else -> "recurring" }
            w.delete(tabela, "id = ?", arrayOf(local.lid.toString()))
            if (local.tipo == "f") w.execSQL("UPDATE expenses SET fixed_id = 0 WHERE fixed_id = ?", arrayOf<Any>(local.lid))
            apagarCodigo(w, d.id)
            return true
        }
        val tipo = m["t"] as? String ?: return false
        val campos = CAMPOS[tipo] ?: return false
        if (local != null) {
            if (local.tipo != tipo) return false
            // Mudou aqui depois da última vez: fica o do celular (será enviado a seguir).
            if (!foto.isNullOrEmpty() && foto != foto(local.doc)) return false
            if (campos.all { igual(local.doc[it], m[it]) }) { salvarFoto(w, d.id, foto(local.doc)); return false }
        } else if (foto != null) {
            return false // apagado aqui e ainda não avisado: será enviado a seguir
        }

        val cv = ContentValues()
        val tabela: String
        when (tipo) {
            "g" -> {
                tabela = "expenses"
                val h = m.txt("h")
                val mesma = local != null && local.doc["d"] == m.txt("d") && (h.isBlank() || local.doc["h"] == h)
                if (!mesma) cv.put("date_ms", ms(m.txt("d"), h) ?: return false)
                cv.put("cents", m.num("v")); cv.put("merchant", m.txt("n")); cv.put("category", m["c"] as? String)
                cv.put("source", m.txt("src").ifBlank { "manual" }); cv.put("pay", m.txt("pay")); cv.put("card", m.txt("card"))
                cv.put("plan_id", plano(w, m.txt("plan"))); cv.put("inst_num", m.num("pn")); cv.put("inst_total", m.num("pt"))
                cv.put("fixed_id", lid(w, "f", m.txt("fx")))
            }
            "e" -> {
                tabela = "incomes"
                val data = ms(m.txt("d"), "") ?: return false
                if (local == null || local.doc["d"] != m.txt("d")) cv.put("date_ms", data)
                cv.put("cents", m.num("v")); cv.put("descr", m.txt("n")); cv.put("kind", m.txt("k").ifBlank { "Outros" })
                cv.put("source", m.txt("src").ifBlank { "manual" })
                cv.put("comp_ym", m.num("ref").let { if (it > 0) it else Recorrentes.ym(data).toLong() })
            }
            else -> {
                tabela = "recurring"
                if (local == null || local.doc["start"] != m.txt("start")) cv.put("start_ms", ms(m.txt("start"), "") ?: return false)
                cv.put("cents", m.num("v")); cv.put("merchant", m.txt("n")); cv.put("category", m["c"] as? String)
                cv.put("day", m.num("day").coerceIn(1, 31)); cv.put("pay", m.txt("pay")); cv.put("active", if (m["on"] == false) 0 else 1)
                cv.put("last_ym", m.num("last")); cv.put("source", m.txt("src").ifBlank { "manual" })
            }
        }
        if (local != null) w.update(tabela, cv, "id = ?", arrayOf(local.lid.toString()))
        else ligar(w, tipo, w.insertOrThrow(tabela, null, cv), d.id)
        w.execSQL("UPDATE sync_ids SET visto = ? WHERE sid = ?", arrayOf<Any>(d.u, d.id))
        return true
    }

    /** Esta versão do item já foi aplicada antes? */
    private fun visto(w: SQLiteDatabase, d: Nuvem.Doc): Boolean =
        w.rawQuery("SELECT 1 FROM sync_ids WHERE sid = ? AND visto = ?", arrayOf(d.id, d.u)).use { it.moveToFirst() }

    private fun lid(w: SQLiteDatabase, tipo: String, sid: String): Long =
        if (sid.isBlank()) 0L
        else w.rawQuery("SELECT lid FROM sync_ids WHERE tipo = ? AND sid = ?", arrayOf(tipo, sid)).use { if (it.moveToFirst()) it.getLong(0) else 0L }

    /** Número local da compra parcelada (cria um se for a primeira parcela que chega). */
    private fun plano(w: SQLiteDatabase, sid: String): Long {
        if (sid.isBlank()) return 0
        val ja = lid(w, "p", sid)
        if (ja > 0) return ja
        val id = w.rawQuery(
            "SELECT MAX(COALESCE((SELECT MAX(plan_id) FROM expenses), 0), COALESCE((SELECT MAX(lid) FROM sync_ids WHERE tipo = 'p'), 0)) + 1", null
        ).use { it.moveToFirst(); it.getLong(0) }
        ligar(w, "p", id, sid)
        return id
    }

    // ---------- Categorias, limites, regras e % de aviso ----------

    private fun cfgLocal(ctx: Context, db: Db): Map<String, Any?> = linkedMapOf(
        "t" to "cfg",
        "cats" to db.categories().map { linkedMapOf("n" to it.name, "e" to it.emoji, "c" to "#%06X".format(it.color and 0xFFFFFF)) },
        "lim" to TreeMap(db.limits()),
        "rules" to TreeMap(db.rules().toMap()),
        "alert" to Prefs.alertPct(ctx),
    )

    private fun aplicarCfg(ctx: Context, db: Db, w: SQLiteDatabase, m: Map<String, Any?>, primeira: Boolean): Boolean {
        val local = cfgLocal(ctx, db)
        if (!primeira && sp(ctx).getString("cfg", "") != foto(local)) return false // mudou aqui: vale o do celular
        val cats = (m["cats"] as? List<*>).orEmpty().mapNotNull { it as? Map<*, *> }.filter { !(it["n"] as? String).isNullOrBlank() }
        if (cats.isNotEmpty()) {
            val nomes = cats.map { it["n"] as String }
            // Na primeira vez junta as duas listas; depois a lista da nuvem substitui a daqui.
            val extras = if (primeira) db.categories().filter { it.name !in nomes } else db.categories().filter { it.name == Db.FALLBACK_CATEGORY && it.name !in nomes }
            w.execSQL("DELETE FROM categories")
            cats.forEachIndexed { i, c ->
                val cor = (c["c"] as? String)?.removePrefix("#")?.toLongOrNull(16) ?: 0x78858A
                w.execSQL("INSERT OR REPLACE INTO categories (name, emoji, color, pos) VALUES (?, ?, ?, ?)", arrayOf<Any>(c["n"] as String, c["e"] as? String ?: "📦", 0xFF000000 or cor, i))
            }
            extras.forEachIndexed { i, c -> w.execSQL("INSERT INTO categories (name, emoji, color, pos) VALUES (?, ?, ?, ?)", arrayOf<Any>(c.name, c.emoji, c.color, cats.size + i)) }
        }
        (m["lim"] as? Map<*, *>)?.let { lim ->
            if (!primeira) w.execSQL("DELETE FROM limits")
            lim.forEach { (c, v) -> if (v is Number && v.toLong() > 0) db.setLimit(c.toString(), v.toLong()) }
        }
        (m["rules"] as? Map<*, *>)?.let { regras ->
            if (!primeira) w.execSQL("DELETE FROM rules")
            regras.forEach { (c, v) -> if (v is String) db.addRule(c.toString(), v) }
        }
        (m["alert"] as? Number)?.let { Prefs.setAlertPct(ctx, it.toInt()) }
        val novo = cfgLocal(ctx, db)
        if (!primeira) sp(ctx).edit().putString("cfg", foto(novo)).commit()
        return foto(novo) != foto(local)
    }

    private fun igual(a: Any?, b: Any?): Boolean = when {
        a is Number && b is Number -> a.toLong() == b.toLong()
        (a == null || a == "") && (b == null || b == "") -> true
        else -> a == b
    }
}
