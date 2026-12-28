/* Regras de e-mail e senha. As mesmas regras estão no celular, em RegrasLogin.kt: mude nos dois. */
(() => {
const MIN = 12;
/* Palavras que não contam como senha: sozinhas ou juntas, são as primeiras que um invasor tenta. */
const COMUNS = ['administrador', 'administrator', 'admin', 'password', 'passw0rd', 'senhaforte', 'senha', 'mudar', 'trocar', 'usuario', 'user', 'root', 'teste', 'test', 'guest', 'convidado',
  'demo', 'login', 'acesso', 'master', 'super', 'welcome', 'bemvindo', 'qwertyuiop', 'qwerty', 'asdfghjkl', 'asdfgh', 'asdf', 'zxcvbnm', 'zxcvbn', 'abcdef', 'abcd', 'abc', 'qwe', 'asd',
  'meusgastos', 'gastos', 'dinheiro', 'brasil', 'flamengo', 'corinthians', 'palmeiras', 'saopaulo', 'iloveyou', 'teamo', 'dragon', 'monkey', 'letmein', 'firebase', 'google', 'android'];
const LOCAIS = ['admin', 'administrador', 'administrator', 'adm', 'root', 'user', 'usuario', 'teste', 'test', 'testes', 'guest', 'convidado', 'demo', 'exemplo', 'example', 'email', 'login', 'senha', 'password',
  'master', 'super', 'suporte', 'support', 'noreply', 'naoresponda', 'nome', 'fulano', 'abc', 'aaa', 'asdf', 'qwerty', '123', '1234', '12345', '123456'];
const DOMINIOS = ['example.com', 'example.org', 'example.net', 'exemplo.com', 'exemplo.com.br', 'email.com', 'teste.com', 'teste.com.br', 'test.com', 'admin.com', 'admin.com.br', 'dominio.com', 'mailinator.com',
  'yopmail.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org', 'trashmail.com', 'sharklasers.com', 'getnada.com', 'maildrop.cc'];
const LEET = {'0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i'};
const semAcento = s => s.toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '');

/** Tira de um texto as palavras comuns. */
const tirar = (s, palavras) => palavras.reduce((t, p) => t.split(p).join(''), s);
/** Tira sequências (1234, 4321, abcd) e repetições (aaa) de 3 ou mais caracteres. */
function tirarSequencias(s) {
  let out = '', i = 0;
  while (i < s.length) {
    let fim = i + 1;
    const passo = fim < s.length ? s.charCodeAt(fim) - s.charCodeAt(i) : 9;
    if (Math.abs(passo) <= 1) while (fim < s.length && s.charCodeAt(fim) - s.charCodeAt(fim - 1) === passo) fim++;
    if (fim - i >= 3) i = fim; else out += s[i++];
  }
  return out;
}
/** O que falta na senha. '' = boa. */
function senha(s, email = '') {
  if (s.length < MIN) return `Use pelo menos ${MIN} caracteres.`;
  if (s.length > 200) return 'Use no máximo 200 caracteres.';
  if (!/[a-z]/.test(s) || !/[A-Z]/.test(s)) return 'Misture letras maiúsculas e minúsculas.';
  if (!/[0-9]/.test(s)) return 'Inclua pelo menos um número.';
  if (!/[\^$*.[\]{}()?"!@#%&/\\,><':;|_~]/.test(s)) return 'Inclua pelo menos um símbolo, como ! @ # % ou *.';
  const base = semAcento(s), local = semAcento(email.split('@')[0]);
  const palavras = [...COMUNS, ...[local, ...local.split(/[^a-z0-9]+/)].filter(p => p.length >= 4)].sort((a, b) => b.length - a.length);
  // Com e sem a troca de letras por números (4dm1n = admin); vale a leitura mais fraca.
  const sobra = t => new Set(tirarSequencias(tirar(t, palavras).replace(/(19|20)\d\d/g, ''))).size;
  const leet = [...base].map(c => LEET[c] || c).join('');
  if (Math.min(sobra(base), sobra(leet)) < 8) return 'Senha fácil de adivinhar. Evite palavras como admin e senha, seu nome, datas e sequências como 1234.';
  return '';
}
/** O que há de errado com o e-mail. '' = pode usar. */
function email(e) {
  const m = e.trim().toLowerCase().match(/^([^\s@]+)@([^\s@]+\.[a-z]{2,})$/);
  if (!m) return 'Digite um e-mail completo, como nome@gmail.com.';
  const local = m[1].replace(/\+.*$/, '').replace(/[._-]/g, '');
  if (LOCAIS.includes(local) || LOCAIS.includes(local.replace(/\d+$/, '')) || DOMINIOS.includes(m[2])) return 'Use o seu e-mail de verdade. E-mails genéricos, como admin ou teste, não são aceitos.';
  return '';
}
/**
 * A senha já vazou em algum site? Pergunta ao Have I Been Pwned só com os 5 primeiros caracteres do
 * código SHA-1 da senha: a senha não sai do aparelho. Sem resposta, não impede o uso.
 */
async function vazada(s) {
  try {
    const h = [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    const r = await fetch('https://api.pwnedpasswords.com/range/' + h.slice(0, 5), {signal: AbortSignal.timeout(5000), referrerPolicy: 'no-referrer', credentials: 'omit'});
    if (!r.ok) return false;
    return (await r.text()).split('\n').some(l => { const [fim, n] = l.trim().split(':'); return fim === h.slice(5) && +n > 0; });
  } catch { return false; }
}
globalThis.RegrasLogin = {MIN, senha, email, vazada};
})();
