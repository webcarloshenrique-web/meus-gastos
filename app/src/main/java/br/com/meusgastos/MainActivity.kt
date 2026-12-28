package br.com.meusgastos

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Badge
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.NavigationDrawerItem
import androidx.compose.material3.NavigationDrawerItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.lightColorScheme
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

enum class Screen(val title: String, val emoji: String) {
    HOME("Meus Gastos", "🏠"),
    ADD("Adicionar gasto", "➕"),
    INCOME("Entradas", "💰"),
    FIXED("Gastos fixos", "🔁"),
    PENDING("Pendentes", "❓"),
    CALENDAR("Calendário", "📅"),
    REPORTS("Relatórios", "📊"),
    BACKUP("Exportar / Backup", "📤"),
    IMPORT("Importar planilha", "📥"),
    LIMITS("Limites", "🎯"),
    CATEGORIES("Categorias", "🏷️"),
    SETTINGS("Ajustes", "⚙️"),
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        Sync.migrar(this)
        Planilha.limparExportados(this)
        val db = Db.get(this)
        Cats.load(db)
        Tema.load(this)
        Recorrentes.gerar(this, db)
        // Na primeira vez, já marca os apps que parecem ser de banco.
        if (!Prefs.hasChosen(this)) {
            Prefs.setAll(this, Banks.apps(this).filter { it.bank }.map { it.pkg }.toSet())
        }
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        }
        val start = runCatching { Screen.valueOf(intent.getStringExtra("screen") ?: "HOME") }.getOrDefault(Screen.HOME)
        setContent {
            val claro = Verde.copy(alpha = 0.16f).compositeOver(Color.White)
            MaterialTheme(
                colorScheme = lightColorScheme(
                    primary = Verde,
                    onPrimary = Color.White,
                    primaryContainer = claro,
                    onPrimaryContainer = TextoForte,
                    secondaryContainer = claro,
                    onSecondaryContainer = TextoForte,
                    background = Fundo,
                    surface = Color.White,
                )
            ) {
                // Trancado, o app sai da tela por completo; ao voltar, reabre onde estava.
                val estado = rememberSaveableStateHolder()
                if (Bloqueio.trancado) TelaBloqueio() else estado.SaveableStateProvider("app") { App(start) }
            }
        }
    }

    override fun onStart() {
        super.onStart()
        Bloqueio.aoMostrar(this)
    }

    override fun onStop() {
        super.onStop()
        if (!isChangingConfigurations) Bloqueio.aoEsconder()
    }
}

/** Estado da janela de atualização (compartilhado com a tela de Ajustes). */
object UpdateUi {
    var info by mutableStateOf<Updater.Info?>(null)
    var status by mutableStateOf("")
    var busy by mutableStateOf(false)
}

@Composable
fun App(start: Screen) {
    val ctx = LocalContext.current
    val db = remember { Db.get(ctx) }
    var screen by rememberSaveable { mutableStateOf(start) }
    var month by rememberSaveable { mutableIntStateOf(0) }
    var addFixo by remember { mutableStateOf(false) }
    val drawer = rememberDrawerState(DrawerValue.Closed)
    val scope = rememberCoroutineScope()
    val tick = Bus.tick.intValue
    val pendentes = remember(tick) { db.pendingCount() }
    val totalMes = remember(tick) { val r = Dates.range(0); db.sumBetween(r.first, r.second) }

    fun go(s: Screen) {
        addFixo = false
        screen = s
        scope.launch { drawer.close() }
    }
    val setMonth: (Int) -> Unit = { month = it.coerceIn(MIN_MONTH, MAX_MONTH) }

    BackHandler(enabled = drawer.isOpen) { scope.launch { drawer.close() } }
    BackHandler(enabled = !drawer.isOpen && screen != Screen.HOME) { screen = Screen.HOME }

    UpdateDialogHost()
    SyncAoVivo()

    ModalNavigationDrawer(
        drawerState = drawer,
        drawerContent = {
            ModalDrawerSheet(drawerContainerColor = Color.White, windowInsets = WindowInsets(0, 0, 0, 0)) {
                Column(Modifier.verticalScroll(rememberScrollState())) {
                    Column(
                        Modifier.fillMaxWidth().background(Brush.linearGradient(listOf(Verde, VerdeClaro)))
                            .statusBarsPadding().padding(20.dp)
                    ) {
                        Text("💰", fontSize = 38.sp)
                        Text("Meus Gastos", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                        Text(
                            "${Dates.full(0)}: ${money(totalMes)}",
                            color = Color.White.copy(alpha = 0.9f), fontSize = 14.sp,
                        )
                    }
                    Spacer(Modifier.height(10.dp))
                    listOf(Screen.HOME, Screen.INCOME, Screen.FIXED, Screen.PENDING, Screen.CALENDAR, Screen.REPORTS)
                        .forEach { s -> DrawerItem(s, screen == s, if (s == Screen.PENDING) pendentes else 0) { go(s) } }
                    HorizontalDivider(Modifier.padding(horizontal = 24.dp, vertical = 8.dp))
                    listOf(Screen.LIMITS, Screen.CATEGORIES, Screen.SETTINGS, Screen.BACKUP, Screen.IMPORT)
                        .forEach { s -> DrawerItem(s, screen == s, 0) { go(s) } }
                    Spacer(Modifier.height(16.dp))
                }
            }
        },
    ) {
        Scaffold(
            topBar = {
                TopBar(
                    title = screen.title,
                    onMenu = { scope.launch { if (drawer.isOpen) drawer.close() else drawer.open() } },
                    onSettings = { screen = Screen.SETTINGS },
                    subtitle = if (screen in listOf(Screen.HOME, Screen.REPORTS, Screen.CALENDAR, Screen.INCOME)) Dates.full(month) else "",
                    badge = pendentes,
                )
            },
            floatingActionButton = {
                if (screen == Screen.HOME) {
                    ExtendedFloatingActionButton(
                        text = { Text("Adicionar", fontSize = 16.sp) },
                        icon = { Icon(Icons.Filled.Add, contentDescription = null) },
                        onClick = { screen = Screen.ADD },
                        containerColor = Verde,
                        contentColor = Color.White,
                    )
                }
            },
            containerColor = Fundo,
        ) { pad ->
            androidx.compose.animation.Crossfade(targetState = screen, label = "tela") { tela ->
            when (tela) {
                Screen.HOME -> HomeScreen(db, pad, month, setMonth) { go(it) }
                Screen.ADD -> AddScreen(db, pad, addFixo) { addFixo = false; screen = Screen.HOME }
                Screen.FIXED -> FixedScreen(db, pad) { addFixo = true; screen = Screen.ADD }
                Screen.INCOME -> IncomeScreen(db, pad, month, setMonth)
                Screen.PENDING -> PendingScreen(db, pad)
                Screen.CALENDAR -> CalendarScreen(db, pad, month, setMonth)
                Screen.REPORTS -> ReportsScreen(db, pad, month, setMonth)
                Screen.BACKUP -> BackupScreen(db, pad, month)
                Screen.IMPORT -> ImportScreen(db, pad)
                Screen.LIMITS -> LimitsScreen(db, pad)
                Screen.CATEGORIES -> CategoriesScreen(db, pad)
                Screen.SETTINGS -> SettingsScreen(db, pad) { go(it) }
            }
            }
        }
    }
}

@Composable
fun DrawerItem(s: Screen, selected: Boolean, badge: Int, onClick: () -> Unit) {
    NavigationDrawerItem(
        label = { Text(if (s == Screen.HOME) "Início" else s.title, fontSize = 17.sp) },
        icon = { Text(s.emoji, fontSize = 22.sp) },
        selected = selected,
        onClick = onClick,
        badge = { if (badge > 0) Badge { Text("$badge") } },
        modifier = Modifier.padding(NavigationDrawerItemDefaults.ItemPadding),
    )
}

@Composable
fun TopBar(title: String, onMenu: () -> Unit, onSettings: () -> Unit, subtitle: String = "", badge: Int = 0) {
    Box(
        Modifier.fillMaxWidth()
            .background(Brush.horizontalGradient(listOf(Verde, VerdeClaro)))
            .statusBarsPadding()
    ) {
        Row(
            Modifier.fillMaxWidth().height(60.dp).padding(horizontal = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onMenu) {
                androidx.compose.material3.BadgedBox(badge = { if (badge > 0) Badge { Text("$badge") } }) {
                    Icon(Icons.Filled.Menu, contentDescription = "Abrir menu", tint = Color.White)
                }
            }
            Column(Modifier.weight(1f)) {
                Text(title, color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                if (subtitle.isNotBlank()) Text(subtitle, color = Color.White.copy(alpha = 0.85f), fontSize = 12.sp, maxLines = 1)
            }
            IconButton(onClick = onSettings) {
                Icon(Icons.Filled.Settings, contentDescription = "Ajustes", tint = Color.White)
            }
        }
    }
}

/** Procura atualização ao abrir o app e mostra a janela "Nova versão disponível". */
@Composable
fun UpdateDialogHost() {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) {
        val r = withContext(Dispatchers.IO) { Updater.check() }
        if (r != null && r.version > BuildConfig.VERSION_CODE && r.version != Prefs.skipped(ctx)) UpdateUi.info = r
    }
    val info = UpdateUi.info ?: return

    AlertDialog(
        onDismissRequest = { if (!UpdateUi.busy) UpdateUi.info = null },
        title = { Text("🎉 Nova versão disponível") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("A versão ${info.name.ifBlank { info.version.toString() }} está pronta. Seus gastos continuam salvos.")
                if (info.notes.isNotBlank()) Text(info.notes.take(400), fontSize = 13.sp, color = TextoSuave)
                if (UpdateUi.status.isNotEmpty()) Text(UpdateUi.status, fontWeight = FontWeight.Medium)
                if (UpdateUi.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            }
        },
        confirmButton = {
            Button(
                enabled = !UpdateUi.busy,
                colors = ButtonDefaults.buttonColors(containerColor = Verde),
                onClick = {
                    if (!Updater.canInstall(ctx)) {
                        Updater.askInstallPermission(ctx)
                        UpdateUi.status = "Ligue \"Permitir desta fonte\" para o Meus Gastos, volte e toque em Atualizar de novo."
                    } else {
                        UpdateUi.busy = true
                        UpdateUi.status = "Baixando a nova versão…"
                        scope.launch {
                            val r = withContext(Dispatchers.IO) { runCatching { Updater.download(ctx, info) } }
                            val f = r.getOrNull()
                            UpdateUi.busy = false
                            if (r.exceptionOrNull() is SecurityException) {
                                UpdateUi.status = "O arquivo baixado não é o Meus Gastos original, por isso não foi instalado."
                            } else if (f == null) {
                                UpdateUi.status = "Não consegui baixar. Confira a internet e tente de novo."
                            } else {
                                UpdateUi.status = ""
                                UpdateUi.info = null
                                Updater.install(ctx, f)
                            }
                        }
                    }
                },
            ) { Text("Atualizar agora") }
        },
        dismissButton = {
            TextButton(enabled = !UpdateUi.busy, onClick = {
                Prefs.skip(ctx, info.version)
                UpdateUi.info = null
            }) { Text("Depois") }
        },
    )
}
