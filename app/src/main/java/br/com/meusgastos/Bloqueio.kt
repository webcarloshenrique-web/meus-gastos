package br.com.meusgastos

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.SystemClock
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Pede a digital, o rosto ou o PIN do celular para abrir o app. A leitura das notificações continua funcionando. */
object Bloqueio {
    /** Tempo fora do app sem precisar desbloquear de novo (dá para ir ao app do banco e voltar). */
    private const val FOLGA_MS = 2 * 60_000L

    var trancado by mutableStateOf(false)
        private set
    private var iniciado = false
    private var saiuEm = 0L

    /** O celular tem PIN, senha, desenho ou digital? Sem isso não há com o que trancar. */
    fun disponivel(c: Context): Boolean = c.getSystemService(KeyguardManager::class.java)?.isDeviceSecure == true
    fun ligado(c: Context): Boolean = Prefs.lock(c) && disponivel(c)

    fun aoMostrar(a: Activity) {
        if (ligado(a) && (!iniciado || SystemClock.elapsedRealtime() - saiuEm > FOLGA_MS)) trancado = true
        iniciado = true
        esconderDosRecentes(a)
    }

    fun aoEsconder() {
        if (!trancado) saiuEm = SystemClock.elapsedRealtime()
    }

    fun liberar() {
        saiuEm = SystemClock.elapsedRealtime()
        trancado = false
    }

    /** Não mostra os valores na tela de apps recentes. Prints feitos por você continuam funcionando. */
    fun esconderDosRecentes(a: Activity) {
        if (Build.VERSION.SDK_INT >= 33) a.setRecentsScreenshotEnabled(!ligado(a))
    }

    @Suppress("DEPRECATION")
    fun pedido(c: Context): Intent? = c.getSystemService(KeyguardManager::class.java)
        ?.createConfirmDeviceCredentialIntent("Meus Gastos", "Confirme que é você para ver seus gastos")
}

@Composable
fun TelaBloqueio() {
    val ctx = LocalContext.current
    val abrir = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        if (it.resultCode == Activity.RESULT_OK) Bloqueio.liberar()
    }
    fun pedir() {
        val i = Bloqueio.pedido(ctx)
        if (i == null) Bloqueio.liberar() else abrir.launch(i)
    }
    LaunchedEffect(Unit) { pedir() }
    Column(
        Modifier.fillMaxSize().background(Brush.linearGradient(listOf(Verde, VerdeClaro))).padding(32.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("🔒", fontSize = 54.sp)
        Text("Meus Gastos", color = Color.White, fontSize = 26.sp, fontWeight = FontWeight.Bold)
        Text("Use a digital, o rosto ou o PIN do celular.", color = Color.White, fontSize = 16.sp, textAlign = TextAlign.Center)
        Button(onClick = { pedir() }, colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Verde)) {
            Text("Desbloquear", fontWeight = FontWeight.Bold)
        }
    }
}

/** Cartão de Ajustes: liga e desliga o bloqueio. Desligar também pede a digital ou o PIN. */
@Composable
fun BloqueioCard() {
    val ctx = LocalContext.current
    var ligado by remember { mutableStateOf(Bloqueio.ligado(ctx)) }
    fun mudar(v: Boolean) {
        Prefs.setLock(ctx, v)
        ligado = Bloqueio.ligado(ctx)
        (ctx as? Activity)?.let { Bloqueio.esconderDosRecentes(it) }
    }
    val confirmar = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        if (it.resultCode == Activity.RESULT_OK) mudar(false)
    }
    AppCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                SectionTitle("🔒 Bloqueio do app")
                Hint(
                    if (Bloqueio.disponivel(ctx)) "Pede a digital, o rosto ou o PIN do celular para abrir, e de novo depois de 2 minutos fora do app."
                    else "Seu celular está sem PIN, senha ou digital. Crie um em Configurações > Segurança para poder trancar o app."
                )
            }
            Switch(
                checked = ligado, enabled = Bloqueio.disponivel(ctx),
                onCheckedChange = { v -> if (v) mudar(true) else Bloqueio.pedido(ctx)?.let { confirmar.launch(it) } },
            )
        }
    }
}
