package br.com.meusgastos

import android.widget.Toast
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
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
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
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
                    e.amigavel()
                } catch (_: Exception) {
                    "Não consegui conectar. Confira a internet."
                }
            }
            ligado = Sync.ligado(ctx)
            ocupado = false
        }
    }

    fun entrar(criar: Boolean) {
        if (email.isBlank() || senha.length < 6) {
            Toast.makeText(ctx, "Preencha o e-mail e uma senha de 6 ou mais caracteres", Toast.LENGTH_SHORT).show()
            return
        }
        val s = senha
        acao("Conectando…") {
            Sync.entrar(ctx, email, s, criar)
            senha = ""
            if (Sync.agora(ctx)) "" else Sync.erro(ctx)
        }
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
            Hint("Conta: ${Sync.email(ctx)}. O que você lança aqui aparece no computador, e o contrário também.")
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(enabled = !ocupado, onClick = { acao("Sincronizando…") { Sync.agora(ctx); "" } }) { Text("Sincronizar agora") }
                TextButton(enabled = !ocupado, onClick = { acao("") { Sync.sair(ctx); "Você saiu. Seus gastos continuam neste celular." } }) { Text("Sair") }
            }
        } else {
            Hint("Use o mesmo e-mail e senha no celular e no computador. Na primeira vez, toque em Criar conta.")
            OutlinedTextField(
                value = email, onValueChange = { email = it }, modifier = Modifier.fillMaxWidth(), singleLine = true,
                label = { Text("E-mail") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
            )
            OutlinedTextField(
                value = senha, onValueChange = { senha = it }, modifier = Modifier.fillMaxWidth(), singleLine = true,
                label = { Text("Senha") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                visualTransformation = PasswordVisualTransformation(),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(enabled = !ocupado, onClick = { entrar(false) }, colors = ButtonDefaults.buttonColors(containerColor = Verde)) { Text("Entrar") }
                OutlinedButton(enabled = !ocupado, onClick = { entrar(true) }) { Text("Criar conta") }
            }
            TextButton(enabled = !ocupado, onClick = {
                if (email.isBlank()) Toast.makeText(ctx, "Digite o e-mail primeiro", Toast.LENGTH_SHORT).show()
                else acao("Enviando…") { Nuvem.esqueciSenha(email.trim()); "Enviamos um e-mail para você criar outra senha." }
            }) { Text("Esqueci a senha") }
        }
        if (msg.isNotBlank()) Text(msg, fontSize = 15.sp, color = TextoForte)
    }
}
