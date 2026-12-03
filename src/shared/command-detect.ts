/**
 * Decides whether typed input should run verbatim in the shell or be sent
 * through the LLM intent layer.
 *
 * Getting this wrong in the "run verbatim" direction just produces a shell
 * error, so the detector is deliberately biased toward interpreting anything
 * that does not look like a real command.
 */

export type InputMode = 'command' | 'intent'

/** Prefix that forces verbatim execution, bypassing the intent layer. */
export const VERBATIM_PREFIX = '!'

/** Executables and cmdlets common enough to treat as "definitely a command". */
const KNOWN_COMMANDS = new Set([
  // version control / package managers
  'git', 'gh', 'npm', 'npx', 'pnpm', 'yarn', 'bun', 'deno', 'pip', 'pip3', 'poetry', 'uv',
  'cargo', 'go', 'mvn', 'gradle', 'dotnet', 'composer', 'gem', 'bundle', 'brew', 'choco',
  'scoop', 'winget', 'apt', 'apt-get', 'yum', 'dnf', 'pacman',
  // runtimes / tooling
  'node', 'python', 'python3', 'py', 'ruby', 'php', 'java', 'javac', 'tsc', 'ts-node',
  'vite', 'webpack', 'eslint', 'prettier', 'jest', 'vitest', 'pytest', 'tox', 'make',
  'cmake', 'ninja', 'rustc', 'clang', 'gcc',
  // containers / cloud
  'docker', 'docker-compose', 'podman', 'kubectl', 'helm', 'terraform', 'vagrant',
  'aws', 'gcloud', 'az', 'heroku', 'flyctl', 'vercel', 'netlify', 'ssh', 'scp', 'rsync',
  // databases
  'psql', 'mysql', 'sqlite3', 'mongo', 'mongosh', 'redis-cli',
  // posix core
  'ls', 'cd', 'pwd', 'cat', 'echo', 'grep', 'find', 'head', 'tail', 'less', 'more',
  'sort', 'uniq', 'wc', 'awk', 'sed', 'cut', 'tr', 'touch', 'mkdir', 'rmdir', 'rm',
  'cp', 'mv', 'ln', 'chmod', 'chown', 'ps', 'top', 'kill', 'killall', 'df', 'du',
  'tar', 'zip', 'unzip', 'curl', 'wget', 'which', 'whoami', 'uname', 'man', 'export',
  'env', 'sudo', 'open', 'code', 'vim', 'nano', 'sl',
  // windows / cmd
  'dir', 'cls', 'clear', 'copy', 'move', 'del', 'erase', 'ren', 'rename', 'type',
  'where', 'tree', 'findstr', 'tasklist', 'taskkill', 'systeminfo', 'hostname',
  'ipconfig', 'ifconfig', 'netstat', 'nslookup', 'ping', 'tracert', 'set', 'start',
  'attrib', 'robocopy', 'sfc', 'chkdsk', 'diskpart', 'shutdown', 'powershell', 'pwsh',
  'cmd', 'wsl', 'explorer'
])

/** PowerShell Verb-Noun cmdlets are recognized structurally, not by name. */
const POWERSHELL_VERBS = new Set([
  'get', 'set', 'new', 'remove', 'copy', 'move', 'rename', 'test', 'invoke', 'start',
  'stop', 'restart', 'select', 'where', 'foreach', 'sort', 'measure', 'out', 'write',
  'read', 'add', 'clear', 'export', 'import', 'convert', 'convertto', 'convertfrom',
  'join', 'split', 'compare', 'find', 'format', 'enable', 'disable', 'install',
  'uninstall', 'update', 'resolve', 'push', 'pop', 'wait', 'receive', 'send'
])

/**
 * Strong Hinglish markers that almost always mean a spoken request.
 * Deliberately excludes short ambiguous words like "aur", "sab", "mera"
 * that can appear as arguments in real commands.
 */
const HINGLISH_MARKERS = [
  'dikhao', 'dikha', 'karo', 'kardo', 'kar do', 'kro', 'banao', 'bana do', 'chalao',
  'chala do', 'hatao', 'hata do', 'mita do', 'bhejo', 'bhej do', 'batao', 'bata do',
  'dekho', 'kitne', 'kitna', 'kaise', 'kaunsa', 'konsa', 'lagao', 'nikalo', 'jodo',
  'update karo', 'band karo', 'shuru karo', 'push kardo', 'commit karo'
]

/** Weaker Hinglish words — only force intent when NOT already a clear shell command. */
const WEAK_HINGLISH = new Set(['sab', 'sabhi', 'mera', 'meri', 'wala', 'wali', 'aur', 'phir'])

/** English phrasings that indicate a request rather than a command. */
const REQUEST_STARTERS = [
  'what', 'why', 'how', 'when', 'where', 'who', 'which', 'can', 'could', 'would',
  'should', 'is', 'are', 'do', 'does', 'did', 'please', 'show', 'list', 'tell',
  'create', 'make', 'delete', 'remove', 'install', 'update', 'check', 'find out',
  'give', 'help', 'i want', 'i need', 'let', 'run the', 'open the', 'switch',
  'start the', 'stop the', 'kill the', 'show me', 'tell me'
]

const DEVANAGARI = /[\u0900-\u097F]/

function looksLikePath(token: string): boolean {
  return (
    token.startsWith('./') ||
    token.startsWith('.\\') ||
    token.startsWith('/') ||
    token.startsWith('~') ||
    /^[a-z]:[\\/]/i.test(token) ||
    /\.(exe|ps1|sh|bat|cmd|py|js|mjs|cjs|ts)$/i.test(token)
  )
}

function isPowershellCmdlet(token: string): boolean {
  const parts = token.split('-')
  return parts.length === 2 && POWERSHELL_VERBS.has(parts[0].toLowerCase()) && parts[1].length > 1
}

function startsAsRequest(lower: string): boolean {
  return REQUEST_STARTERS.some((starter) => lower === starter || lower.startsWith(`${starter} `))
}

export function detectInputMode(input: string): InputMode {
  const trimmed = input.trim()
  if (!trimmed) return 'command'

  // Explicit override: "!git status" always runs verbatim.
  if (trimmed.startsWith(VERBATIM_PREFIX)) return 'command'

  // Any Devanagari, or a question, is a request.
  if (DEVANAGARI.test(trimmed)) return 'intent'
  if (trimmed.endsWith('?')) return 'intent'

  const lower = trimmed.toLowerCase()
  const words = lower.split(/\s+/)
  const firstToken = words[0]

  // Shell syntax that natural language never contains.
  const hasShellSyntax = /[|><]|&&|\|\||\$\(|`/.test(trimmed)

  const firstIsCommand =
    KNOWN_COMMANDS.has(firstToken) || isPowershellCmdlet(firstToken) || looksLikePath(firstToken)

  // Strong Hinglish verbs win even when the line starts with a real command,
  // e.g. "git status dikhao" must be interpreted, not executed.
  const hasStrongHinglish = HINGLISH_MARKERS.some((marker) =>
    marker.includes(' ') ? lower.includes(marker) : words.includes(marker)
  )
  if (hasStrongHinglish) return 'intent'

  // "start the server" / "show me logs" — English request phrasings.
  if (startsAsRequest(lower) && !hasShellSyntax) {
    // If it also looks like a real short command ("start ."), keep as command.
    if (!(firstIsCommand && words.length <= 2 && !/\b(the|my|a|an|all|me|please)\b/.test(lower))) {
      return 'intent'
    }
  }

  if (firstIsCommand) {
    return 'command'
  }

  if (hasShellSyntax) return 'command'

  // Weak Hinglish ("sab node_modules hata do" already caught by strong "hata do";
  // "sab files list" alone is intent).
  if (words.some((word) => WEAK_HINGLISH.has(word))) return 'intent'

  // A lone unknown token is probably still a binary the user has installed.
  if (words.length === 1) return 'command'

  return 'intent'
}

/** Strips the verbatim-execution prefix, if present. */
export function stripVerbatimPrefix(input: string): string {
  const trimmed = input.trim()
  return trimmed.startsWith(VERBATIM_PREFIX) ? trimmed.slice(1).trim() : trimmed
}

/** Friendly one-liner for LLM / network failures shown in the HUD. */
export function friendlyLlmError(raw: string): string {
  const text = raw.trim()
  if (/timed out/i.test(text)) return 'Model timed out — try again, or set MYNAH_LLM_MODEL=sarvam-30b'
  if (/403|invalid.?api.?key|authentication/i.test(text)) return 'LLM API key rejected — check SARVAM_API_KEY in .env'
  if (/402|insufficient.?quota|no.?credits?|billing/i.test(text)) {
    return 'Sarvam has no credits available — top up billing or check your plan, then retry'
  }
  if (/429|rate.?limit|quota/i.test(text)) return 'LLM rate limit hit — wait a moment and retry'
  if (/ECONNREFUSED|fetch failed|ENOTFOUND/i.test(text)) return 'Cannot reach the LLM — check network / Ollama'
  if (/No LLM provider/i.test(text)) return text
  if (/empty completion/i.test(text)) return 'Model returned an empty reply twice — please retry'
  if (text.length > 140) return `${text.slice(0, 137)}…`
  return text
}
