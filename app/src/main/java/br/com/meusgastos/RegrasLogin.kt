package br.com.meusgastos

import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.text.Normalizer

/** Regras de e-mail e senha. As mesmas regras estão no computador, em docs/senha.js: mude nos dois. */
object RegrasLogin {
    const val MIN = 12

    /** Palavras que não contam como senha: sozinhas ou juntas, são as primeiras que um invasor tenta. */
    private val COMUNS = listOf(
        "administrador", "administrator", "admin", "password", "passw0rd", "senhaforte", "senha", "mudar", "trocar", "usuario", "user", "root", "teste", "test", "guest", "convidado",
        "demo", "login", "acesso", "master", "super", "welcome", "bemvindo", "qwertyuiop", "qwerty", "asdfghjkl", "asdfgh", "asdf", "zxcvbnm", "zxcvbn", "abcdef", "abcd", "abc", "qwe", "asd",
        "meusgastos", "gastos", "dinheiro", "brasil", "flamengo", "corinthians", "palmeiras", "saopaulo", "iloveyou", "teamo", "dragon", "monkey", "letmein", "firebase", "google", "android",
    )
    private val LOCAIS = setOf(
        "admin", "administrador", "administrator", "adm", "root", "user", "usuario", "teste", "test", "testes", "guest", "convidado", "demo", "exemplo", "example", "email", "login", "senha", "password",
        "master", "super", "suporte", "support", "noreply", "naoresponda", "nome", "fulano", "abc", "aaa", "asdf", "qwerty", "123", "1234", "12345", "123456",
    )
    private val DOMINIOS = setOf(
        "example.com", "example.org", "example.net", "exemplo.com", "exemplo.com.br", "email.com", "teste.com", "teste.com.br", "test.com", "admin.com", "admin.com.br", "dominio.com", "mailinator.com",
        "yopmail.com", "guerrillamail.com", "10minutemail.com", "tempmail.com", "temp-mail.org", "trashmail.com", "sharklasers.com", "getnada.com", "maildrop.cc",
    )
    private val LEET = mapOf('0' to 'o', '1' to 'i', '3' to 'e', '4' to 'a', '5' to 's', '7' to 't', '@' to 'a', '$' to 's', '!' to 'i')
    private const val SIMBOLOS = "^$*.[]{}()?\"!@#%&/\\,><':;|_~"
    private val ANO = Regex("(19|20)[0-9][0-9]")
    private val EMAIL = Regex("^([^\\s@]+)@([^\\s@]+\\.[a-z]{2,})$")

    private fun semAcento(s: String) = Normalizer.normalize(s.lowercase(), Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "")

    /** Tira sequências (1234, 4321, abcd) e repetições (aaa) de 3 ou mais caracteres. */
    private fun tirarSequencias(s: String): String {
        val out = StringBuilder()
        var i = 0
        while (i < s.length) {
            var fim = i + 1
            val passo = if (fim < s.length) s[fim].code - s[i].code else 9
            if (passo in -1..1) while (fim < s.length && s[fim].code - s[fim - 1].code == passo) fim++
            if (fim - i >= 3) i = fim else out.append(s[i++])
        }
        return out.toString()
    }

    /** O que falta na senha. Vazio = boa. */
    fun senha(s: String, email: String = ""): String {
        if (s.length < MIN) return "Use pelo menos $MIN caracteres."
        if (s.length > 200) return "Use no máximo 200 caracteres."
        if (s.none { it in 'a'..'z' } || s.none { it in 'A'..'Z' }) return "Misture letras maiúsculas e minúsculas."
        if (s.none { it in '0'..'9' }) return "Inclua pelo menos um número."
        if (s.none { it in SIMBOLOS }) return "Inclua pelo menos um símbolo, como ! @ # % ou *."
        val base = semAcento(s)
        val local = semAcento(email.substringBefore('@'))
        val palavras = (COMUNS + (local.split(Regex("[^a-z0-9]+")) + local).filter { it.length >= 4 }).sortedByDescending { it.length }
        // Com e sem a troca de letras por números (4dm1n = admin); vale a leitura mais fraca.
        fun sobra(t: String) = tirarSequencias(palavras.fold(t) { a, p -> a.replace(p, "") }.replace(ANO, "")).toSet().size
        val leet = base.map { LEET[it] ?: it }.joinToString("")
        if (minOf(sobra(base), sobra(leet)) < 8) return "Senha fácil de adivinhar. Evite palavras como admin e senha, seu nome, datas e sequências como 1234."
        return ""
    }

    /** O que há de errado com o e-mail. Vazio = pode usar. */
    fun email(e: String): String {
        val m = EMAIL.find(e.trim().lowercase()) ?: return "Digite um e-mail completo, como nome@gmail.com."
        val local = m.groupValues[1].substringBefore('+').replace(Regex("[._-]"), "")
        if (local in LOCAIS || local.trimEnd { it in '0'..'9' } in LOCAIS || m.groupValues[2] in DOMINIOS) {
            return "Use o seu e-mail de verdade. E-mails genéricos, como admin ou teste, não são aceitos."
        }
        return ""
    }

    // Trocado só nos testes
    var enderecoVazadas = "https://api.pwnedpasswords.com/range/"

    /**
     * A senha já vazou em algum site? Pergunta ao Have I Been Pwned só com os 5 primeiros caracteres do
     * código SHA-1 da senha: a senha não sai do celular. Sem resposta, não impede o uso.
     */
    fun vazada(s: String): Boolean = try {
        val h = MessageDigest.getInstance("SHA-1").digest(s.toByteArray(Charsets.UTF_8)).joinToString("") { "%02X".format(it) }
        val c = URL(enderecoVazadas + h.take(5)).openConnection() as HttpURLConnection
        c.connectTimeout = 5_000
        c.readTimeout = 5_000
        c.setRequestProperty("User-Agent", "MeusGastos-App")
        try {
            c.responseCode == 200 && c.inputStream.bufferedReader().useLines { ls ->
                ls.any { l -> l.trim().split(':').let { it.size == 2 && it[0] == h.drop(5) && it[1] != "0" } }
            }
        } finally {
            c.disconnect()
        }
    } catch (_: Exception) {
        false
    }
}
