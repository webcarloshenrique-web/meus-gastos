package br.com.meusgastos

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/**
 * Passos para entrar na conta: senha, senha forte, e-mail confirmado e código do autenticador.
 * Fica fora da tela porque a pessoa sai do app no meio do caminho (para abrir o e-mail ou o autenticador).
 * As funções falam com a internet: rode fora da tela principal. Devolvem a mensagem a mostrar (vazio = tudo certo).
 */
object Acesso {
    enum class Passo { ENTRAR, CODIGO, SENHA, EMAIL, ATIVAR }

    var passo by mutableStateOf(Passo.ENTRAR)
        private set
    /** Por que a senha atual não serve (passo SENHA). */
    var motivo by mutableStateOf("")
        private set
    /** Chave de reserva do autenticador (passo ATIVAR). */
    var chave by mutableStateOf("")
        private set
    var email by mutableStateOf("")
        private set

    private var conta: Nuvem.Conta? = null
    private var senha = ""
    private var pede: Nuvem.PedeCodigo? = null
    private var ativacao: Nuvem.Ativacao? = null

    /** Quem termina os passos (trocado só nos testes). */
    var aoTerminar: (Context?, Nuvem.Conta) -> String = { c, k ->
        Sync.conectar(c!!, k)
        if (Sync.agora(c)) "" else Sync.erro(c)
    }

    fun cancelar() {
        conta = null; pede = null; ativacao = null
        senha = ""; motivo = ""; chave = ""
        passo = Passo.ENTRAR
    }

    fun entrar(ctx: Context?, mail: String, s: String): String {
        val r = Nuvem.entrar(mail.trim(), s)
        senha = s
        email = mail.trim()
        if (r.pede != null) {
            pede = r.pede
            passo = Passo.CODIGO
            return ""
        }
        conta = r.conta
        return avancar(ctx)
    }

    fun criar(ctx: Context?, mail: String, s: String): String {
        val e = mail.trim()
        val falta = RegrasLogin.email(e).ifBlank { RegrasLogin.senha(s, e) }.ifBlank { vazou(s) }
        if (falta.isNotBlank()) return falta
        conta = Nuvem.criar(e, s)
        senha = s
        email = e
        return avancar(ctx)
    }

    fun codigo(ctx: Context?, c: String): String {
        conta = Nuvem.confirmarCodigo(pede ?: return recomecar(), c)
        return avancar(ctx)
    }

    fun novaSenha(ctx: Context?, s: String): String {
        val k = conta ?: return recomecar()
        val falta = RegrasLogin.senha(s, email).ifBlank { vazou(s) }
        if (falta.isNotBlank()) return falta
        conta = Nuvem.trocarSenha(k, s)
        senha = s
        return avancar(ctx)
    }

    fun emailConfirmado(ctx: Context?): String {
        val k = conta ?: return recomecar()
        if (!Nuvem.perfil(k.idToken).confirmado) return "Ainda não recebemos a confirmação. Abra o link do e-mail e tente de novo."
        conta = Nuvem.renovar(k) // o passe novo já traz o e-mail confirmado
        return avancar(ctx)
    }

    fun reenviarEmail(): String {
        Nuvem.enviarConfirmacao((conta ?: return recomecar()).idToken)
        return "Enviado."
    }

    fun ativar(ctx: Context?, c: String): String {
        val k = conta ?: return recomecar()
        conta = Nuvem.ativar(k.idToken, ativacao ?: return recomecar(), c)
        return avancar(ctx)
    }

    private fun recomecar(): String {
        cancelar()
        return "O tempo acabou. Entre de novo."
    }

    private fun vazou(s: String) = if (RegrasLogin.vazada(s)) "Essa senha já apareceu em vazamentos de outros sites. Escolha outra." else ""

    /** Leva a conta até o próximo requisito que falta; quando não falta nenhum, começa a sincronizar. */
    private fun avancar(ctx: Context?): String {
        val k = conta ?: return recomecar()
        val falta = RegrasLogin.senha(senha, email).ifBlank { vazou(senha) }
        if (falta.isNotBlank()) {
            motivo = falta
            passo = Passo.SENHA
            return ""
        }
        val p = Nuvem.perfil(k.idToken)
        if (!p.confirmado) {
            passo = Passo.EMAIL
            Nuvem.enviarConfirmacao(k.idToken)
            return ""
        }
        if (NuvemConfig.MFA && !p.temFator) {
            val a = Nuvem.iniciarAtivacao(k.idToken)
            ativacao = a
            chave = a.chave
            passo = Passo.ATIVAR
            return ""
        }
        if (NuvemConfig.MFA && !k.comCodigo) {
            // Já tem o autenticador, mas esta entrada ainda não passou por ele: pede o código.
            pede = Nuvem.entrar(email, senha).pede ?: return recomecar()
            chave = ""
            passo = Passo.CODIGO
            return "Agora digite o próximo código que aparecer no autenticador."
        }
        val r = aoTerminar(ctx, k)
        cancelar()
        return r
    }
}
