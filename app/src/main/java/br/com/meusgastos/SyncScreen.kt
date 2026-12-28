package br.com.meusgastos

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.PersistableBundle
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Date

/** Sincroniza ao abrir o app e, enquanto ele estiver na tela, a cada 30 segundos. */
@Composable
fun SyncAoVivo() {
    val ctx = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    var aberto by remember { mutableStateOf(false) }
    DisposableEffect(lifecycle) {
        val obs = LifecycleEventObserver { _, ev ->
            if (ev == Lifecycle.Event.ON_RESUME) aberto = true
            if (ev == Lifecycle.Event.ON_PAUSE) aberto = false
        }
        lifecycle.addObserver(obs)
        onDispose { lifecycle.removeObserver(obs) }
    }
    LaunchedEffect(aberto) {
        while (aberto) {
            Sync.pedir(ctx, 0)
            delay(30_000)
        }
    }
}

/** Cartão de Ajustes: entrar na conta e ver se está tudo sincronizado. */
@Composable
fun SyncCard() {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val tick = Bus.sync.intValue
    var ligado by remember(tick) { mutableStateOf(Sync.ligado(ctx)) }
    var email by rememberSaveable { mutableStateOf(Sync.email(ctx)) }
    var senha by remember { mutableStateOf("") }
    var senha2 by remember { mutableStateOf("") }
    var codigo by remember { mutableStateOf("") }
    var guardei by rememberSaveable { mutableStateOf(false) }
    var ocupado by remember { mutableStateOf(false) }
    var msg by remember { mutableStateOf("") }

    fun acao(espera: String, f: () -> String) {
        ocupado = true
        msg = espera
        scope.launch {
            msg = withContext(Dispatchers.IO) {
                try {
                    f()
                } catch (e: NuvemErro) {
                    if (e.recomecar) Acesso.cancelar()
                    e.amigavel()
                } catch (_: java.io.IOException) {
                    "Não consegui conectar. Confira a internet."
                } catch (_: Exception) {
                    "Não deu certo. Tente de novo."
                }
            }
            codigo = ""
            ligado = Sync.ligado(ctx)
            ocupado = false
        }
    }

    /** Lê a senha digitada e já a apaga da tela. */
    fun comSenha(f: (String) -> String) {
        if (email.isBlank() || senha.isEmpty()) {
            msg = "Preencha o e-mail e a senha."
            return
        }
        val s = senha
        senha = ""
        acao("Conectando…") { f(s) }
    }

    fun comCodigo(f: (String) -> String) {
        val c = codigo.filter { it.isDigit() }
        if (c.length != 6) msg = "Digite os 6 números do código." else acao("Conferindo…") { f(c) }
    }

    AppCard {
        SectionTitle("🔄 Sincronizar com o computador")
        if (ligado) {
            val erro = remember(tick) { Sync.erro(ctx) }
            val ultima = remember(tick) { Sync.ultima(ctx) }
            Text(
                if (erro.isNotBlank()) "⚠️ $erro" else if (ultima > 0) "✅ Sincronizado em ${dateFmt.format(Date(ultima))}" else "Sincronizando…",
                fontSize = 16.sp, fontWeight = FontWeight.Bold, color = if (erro.isNotBlank()) Vermelho else Verde,
            )
            Hint("Conta: ${Sync.email(ctx)}, com verificação em duas etapas. O que você lança aqui aparece no computador, e o contrário também.")
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(enabled = !ocupado, onClick = { acao("Sincronizando…") { Sync.agora(ctx); "" } }) { Text("Sincronizar agora") }
                TextButton(enabled = !ocupado, onClick = { acao("Saindo…") { Sync.sair(ctx); "Você saiu. Seus gastos continuam neste celular." } }) { Text("Sair") }
            }
        } else when (Acesso.passo) {
            Acesso.Passo.ENTRAR -> {
                val aviso = remember(tick) { Sync.erro(ctx) }
                if (aviso.isNotBlank() && msg.isBlank()) Text(aviso, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = TextoForte)
                Hint("Use o mesmo e-mail e senha no celular e no computador.")
                OutlinedTextField(
                    value = email, onValueChange = { email = it }, modifier = Modifier.fillMaxWidth(), singleLine = true,
                    label = { Text("E-mail") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                )
                CampoSenha("Senha", senha) { senha = it }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(enabled = !ocupado, onClick = { comSenha { Acesso.entrar(ctx, email, it) } }, colors = ButtonDefaults.buttonColors(containerColor = Verde)) { Text("Entrar") }
                    OutlinedButton(enabled = !ocupado, onClick = { comSenha { Acesso.criar(ctx, email, it) } }) { Text("Criar conta") }
                }
                TextButton(enabled = !ocupado, onClick = {
                    if (email.isBlank()) msg = "Digite o e-mail primeiro."
                    else acao("Enviando…") { Nuvem.esqueciSenha(email.trim()); "Se existir uma conta com esse e-mail, enviamos um link para criar outra senha." }
                }) { Text("Esqueci a senha") }
            }

            Acesso.Passo.CODIGO -> {
                Titulo("Código de segurança")
                Hint("Abra o app autenticador e digite o código de 6 números do Meus Gastos.")
                CampoCodigo(codigo) { codigo = it }
                Botoes("Confirmar", ocupado, { msg = "" }) { comCodigo { Acesso.codigo(ctx, it) } }
                Hint("Trocou de celular? Adicione no autenticador novo a chave de reserva que você guardou.")
            }

            Acesso.Passo.SENHA -> {
                Titulo("Crie uma senha mais forte")
                Hint("Sua senha atual não é segura. ${Acesso.motivo}")
                CampoSenha("Nova senha", senha) { senha = it }
                CampoSenha("Repita a nova senha", senha2) { senha2 = it }
                Hint("Pelo menos ${RegrasLogin.MIN} caracteres, com maiúscula, minúscula, número e símbolo. Dica: junte quatro palavras sem relação entre si. A nova senha vale também no computador.")
                Botoes("Salvar a senha", ocupado, { msg = "" }) {
                    if (senha != senha2) msg = "As duas senhas estão diferentes."
                    else { senha2 = ""; comSenha { Acesso.novaSenha(ctx, it) } }
                }
            }

            Acesso.Passo.EMAIL -> {
                Titulo("Confirme seu e-mail")
                Hint("Enviamos um link para ${Acesso.email}. Abra o link e volte aqui. Se não achar, olhe na caixa de spam.")
                Botoes("Já confirmei", ocupado, { msg = "" }) { acao("Conferindo…") { Acesso.emailConfirmado(ctx) } }
                TextButton(enabled = !ocupado, onClick = { acao("Enviando…") { Acesso.reenviarEmail() } }) { Text("Enviar de novo") }
            }

            Acesso.Passo.ATIVAR -> {
                Titulo("Ative a verificação em duas etapas")
                Hint("Assim, só a senha não basta para abrir seus gastos. Você precisa de um app autenticador, como o Google Authenticator.")
                Hint("1. Toque em \"Abrir no autenticador\". Se não abrir, copie a chave e adicione-a no autenticador com o nome Meus Gastos.")
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = { if (!abrirAutenticador(ctx)) msg = "Não achei um app autenticador. Instale um ou use a chave." }) { Text("Abrir no autenticador") }
                    OutlinedButton(onClick = { copiarChave(ctx); msg = "Chave copiada." }) { Text("Copiar chave") }
                }
                Hint("2. Guarde esta chave de reserva em lugar seguro, fora do celular. É ela que recupera seu acesso se você perder o aparelho:")
                SelectionContainer { Text(Acesso.chave.chunked(4).joinToString(" "), fontSize = 17.sp, fontFamily = FontFamily.Monospace, color = TextoForte) }
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.clickable { guardei = !guardei }) {
                    Checkbox(checked = guardei, onCheckedChange = { guardei = it })
                    Text("Já guardei a chave de reserva", fontSize = 15.sp, color = TextoForte)
                }
                Hint("3. Digite o código de 6 números que apareceu no autenticador:")
                CampoCodigo(codigo) { codigo = it }
                Botoes("Ativar", ocupado, { msg = "" }) {
                    if (!guardei) msg = "Guarde a chave de reserva e marque a caixa antes de continuar." else comCodigo { Acesso.ativar(ctx, it) }
                }
            }
        }
        if (msg.isNotBlank()) Text(msg, fontSize = 15.sp, color = TextoForte)
    }
}

@Composable
private fun Titulo(t: String) = Text(t, fontSize = 18.sp, fontWeight = FontWeight.Bold, color = TextoForte)

@Composable
private fun CampoSenha(rotulo: String, valor: String, mudar: (String) -> Unit) = OutlinedTextField(
    value = valor, onValueChange = mudar, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text(rotulo) },
    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password), visualTransformation = PasswordVisualTransformation(),
)

@Composable
private fun CampoCodigo(valor: String, mudar: (String) -> Unit) = OutlinedTextField(
    value = valor, onValueChange = { v -> mudar(v.filter { it.isDigit() }.take(6)) }, modifier = Modifier.fillMaxWidth(), singleLine = true,
    label = { Text("Código de 6 números") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
)

@Composable
private fun Botoes(texto: String, ocupado: Boolean, aoCancelar: () -> Unit, acao: () -> Unit) =
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Button(enabled = !ocupado, onClick = acao, colors = ButtonDefaults.buttonColors(containerColor = Verde)) { Text(texto) }
        TextButton(enabled = !ocupado, onClick = { Acesso.cancelar(); aoCancelar() }) { Text("Cancelar") }
    }

private fun abrirAutenticador(ctx: Context): Boolean = try {
    val conta = Uri.encode("Meus Gastos:${Acesso.email}")
    ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("otpauth://totp/$conta?secret=${Acesso.chave}&issuer=Meus%20Gastos&algorithm=SHA1&digits=6&period=30")))
    true
} catch (_: ActivityNotFoundException) {
    false
}

private fun copiarChave(ctx: Context) {
    val clip = ClipData.newPlainText("chave", Acesso.chave)
    // O Android não mostra a chave no aviso de "copiado" nem no histórico do teclado.
    clip.description.extras = PersistableBundle().apply { putBoolean("android.content.extra.IS_SENSITIVE", true) }
    ctx.getSystemService(ClipboardManager::class.java)?.setPrimaryClip(clip)
}
