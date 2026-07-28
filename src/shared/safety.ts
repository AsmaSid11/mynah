/**
 * Command safety heuristics.
 *
 * This module is the authoritative risk classifier: the LLM's own
 * `risk_level` is only ever a hint, and the main process escalates using
 * these rules before anything reaches the PTY. Shared with the renderer so
 * the HUD can explain *why* a command needs confirmation.
 */

import type { RiskLevel } from './types'

export interface RiskAssessment {
  riskLevel: RiskLevel
  /** Human-readable justification, shown in the HUD for destructive commands. */
  reason: string | null
}

interface Rule {
  pattern: RegExp
  reason: string
}

/**
 * Anything matching these requires explicit user confirmation. Rules are
 * intentionally broad — a false "needs confirmation" costs one keypress,
 * a false "safe" can cost a filesystem.
 */
const DESTRUCTIVE_RULES: Rule[] = [
  // --- filesystem deletion -------------------------------------------------
  { pattern: /\brm\s+(-[a-z]*\s+)*-[a-z]*[rf]/i, reason: 'Recursive/forced file deletion (rm)' },
  { pattern: /\brm\s+-{1,2}(recursive|force)/i, reason: 'Recursive/forced file deletion (rm)' },
  { pattern: /\b(remove-item|ri)\b[^|;]*-(recurse|force)/i, reason: 'PowerShell recursive/forced delete' },
  { pattern: /\bremove-item\b[^|;]*\*/i, reason: 'PowerShell wildcard delete' },
  { pattern: /\b(del|erase)\b[^|;]*\/(s|q|f)\b/i, reason: 'Forced/recursive delete (del)' },
  { pattern: /\bdel\s+[^|;]*\*\.\*/i, reason: 'Wildcard delete (del *.*)' },
  { pattern: /\b(rd|rmdir)\b[^|;]*\/s\b/i, reason: 'Recursive directory removal' },
  { pattern: /\bunlink\b/i, reason: 'File unlink' },
  { pattern: /\btruncate\s+-s\s*0/i, reason: 'File truncation' },
  { pattern: /\bfind\b[^|;]*-delete\b/i, reason: 'Bulk delete via find' },
  { pattern: /\bshred\b/i, reason: 'Secure file erase' },

  // --- disks and devices ---------------------------------------------------
  { pattern: /\bmkfs(\.[a-z0-9]+)?\b/i, reason: 'Filesystem format (mkfs)' },
  { pattern: /\bformat\s+[a-z]:/i, reason: 'Drive format' },
  { pattern: /\b(format-volume|clear-disk|remove-partition|initialize-disk)\b/i, reason: 'Disk/volume modification' },
  { pattern: /\b(diskpart|fdisk|parted)\b/i, reason: 'Partition table editor' },
  { pattern: /\bdd\s+.*\bof=/i, reason: 'Raw disk write (dd)' },
  { pattern: />\s*\/dev\/(sd|nvme|hd|disk)/i, reason: 'Write to block device' },

  // --- git history / remote rewrites --------------------------------------
  { pattern: /\bgit\s+push\b[^|;]*(--force\b|--force-with-lease\b|\s-f\b)/i, reason: 'Force push rewrites remote history' },
  { pattern: /\bgit\s+reset\b[^|;]*--hard\b/i, reason: 'Hard reset discards local changes' },
  { pattern: /\bgit\s+clean\b[^|;]*-[a-z]*f/i, reason: 'git clean deletes untracked files' },
  { pattern: /\bgit\s+checkout\b[^|;]*(--force|\s-f\b)/i, reason: 'Forced checkout discards changes' },
  { pattern: /\bgit\s+branch\b[^|;]*\s-D\b/i, reason: 'Force branch deletion' },
  { pattern: /\bgit\s+(tag|remote)\b[^|;]*\s(-d|remove|rm)\b/i, reason: 'Deletes git tag/remote' },
  { pattern: /\bgit\s+(filter-branch|filter-repo)\b/i, reason: 'Rewrites entire git history' },
  { pattern: /\bgit\s+push\b[^|;]*\s:\S/i, reason: 'Deletes a remote branch' },
  { pattern: /\bgit\s+stash\s+(drop|clear)\b/i, reason: 'Discards stashed work' },

  // --- databases -----------------------------------------------------------
  { pattern: /\bdrop\s+(database|schema|table|collection|index)\b/i, reason: 'SQL DROP destroys data' },
  { pattern: /\btruncate\s+table\b/i, reason: 'SQL TRUNCATE empties a table' },
  { pattern: /\bdelete\s+from\b/i, reason: 'SQL DELETE removes rows' },
  { pattern: /\bdb\.\w+\.(drop|remove|deleteMany)\s*\(/i, reason: 'MongoDB delete/drop' },
  { pattern: /\bflushall\b|\bflushdb\b/i, reason: 'Redis flush wipes the datastore' },

  // --- containers, clusters, infra -----------------------------------------
  { pattern: /\bdocker\s+(rm|rmi)\b[^|;]*(-f|--force)/i, reason: 'Force-removes Docker resources' },
  { pattern: /\bdocker\s+(system|image|volume|network|container)\s+prune\b/i, reason: 'Docker prune deletes resources' },
  { pattern: /\bdocker\s+volume\s+rm\b/i, reason: 'Deletes a Docker volume' },
  { pattern: /\bdocker[- ]compose\b[^|;]*\bdown\b[^|;]*(-v|--volumes)/i, reason: 'Removes compose volumes' },
  { pattern: /\bkubectl\s+delete\b/i, reason: 'Deletes Kubernetes resources' },
  { pattern: /\bhelm\s+(uninstall|delete)\b/i, reason: 'Uninstalls a Helm release' },
  { pattern: /\bterraform\s+(destroy|apply)\b/i, reason: 'Mutates real infrastructure' },
  { pattern: /\baws\s+s3\s+(rb|rm)\b/i, reason: 'Deletes S3 bucket/objects' },
  { pattern: /\b(gcloud|az)\b[^|;]*\bdelete\b/i, reason: 'Deletes cloud resources' },

  // --- publishing / irreversible side effects ------------------------------
  { pattern: /\b(npm|yarn|pnpm)\s+(publish|unpublish)\b/i, reason: 'Publishes/unpublishes a package' },
  { pattern: /\b(npm|yarn|pnpm)\s+(remove|uninstall)\b/i, reason: 'Removes dependencies' },
  { pattern: /\b(apt|apt-get|yum|dnf|pacman)\b[^|;]*\b(remove|purge|autoremove)\b/i, reason: 'Uninstalls system packages' },
  { pattern: /\b(winget|choco|scoop)\s+uninstall\b/i, reason: 'Uninstalls software' },
  { pattern: /\buninstall-\w+/i, reason: 'PowerShell uninstall cmdlet' },

  // --- processes, power, system state --------------------------------------
  { pattern: /\b(shutdown|reboot|halt|poweroff|restart-computer|stop-computer)\b/i, reason: 'Shuts down or restarts the machine' },
  { pattern: /\btaskkill\b[^|;]*\/f\b/i, reason: 'Force-kills processes' },
  { pattern: /\b(pkill|killall)\b/i, reason: 'Kills processes by name' },
  { pattern: /\bkill\s+-9\b/i, reason: 'SIGKILL to a process' },
  { pattern: /\bstop-process\b[^|;]*-force/i, reason: 'Force-stops processes' },
  { pattern: /\breg\s+delete\b|\bregedit\b|\bbcdedit\b/i, reason: 'Modifies Windows registry/boot config' },
  { pattern: /\bset-executionpolicy\b/i, reason: 'Weakens PowerShell script policy' },
  { pattern: /\bnetsh\s+(advfirewall|firewall)\b/i, reason: 'Changes firewall rules' },

  // --- privilege and permissions ------------------------------------------
  { pattern: /(^|[|;&]\s*)sudo\b/i, reason: 'Runs with elevated privileges (sudo)' },
  { pattern: /\bstart-process\b[^|;]*-verb\s+runas/i, reason: 'Requests admin elevation' },
  { pattern: /\bchmod\b[^|;]*\b777\b/i, reason: 'Grants world-writable permissions' },
  { pattern: /\bchown\b[^|;]*-R\b/i, reason: 'Recursive ownership change' },
  { pattern: /\bicacls\b[^|;]*\/grant/i, reason: 'Changes Windows ACLs' },

  // --- remote code execution ----------------------------------------------
  { pattern: /\b(curl|wget|iwr|invoke-webrequest)\b[^|]*\|\s*(sh|bash|zsh|python|iex|invoke-expression)/i, reason: 'Pipes downloaded code straight into a shell' },
  { pattern: /\b(iex|invoke-expression)\b/i, reason: 'Executes a dynamically built string' },
  { pattern: /\beval\b/i, reason: 'Executes a dynamically built string' },
  { pattern: /\bbase64\s+-d\b[^|]*\|/i, reason: 'Decodes and pipes opaque payload' },

  // --- shell fork bomb -----------------------------------------------------
  { pattern: /:\s*\(\s*\)\s*\{.*\|.*&.*\}\s*;/, reason: 'Fork bomb' },

  // --- overwriting env / secrets ------------------------------------------
  { pattern: />\s*\.env\b/i, reason: 'Overwrites environment/secret file' },
  { pattern: /\bgit\s+config\b[^|;]*--global\b/i, reason: 'Changes global git configuration' }
]

/** Classifies a single shell command line. */
export function classifyRisk(command: string): RiskAssessment {
  const normalized = command.trim()
  if (!normalized) {
    return { riskLevel: 'destructive', reason: 'Empty command' }
  }

  for (const rule of DESTRUCTIVE_RULES) {
    if (rule.pattern.test(normalized)) {
      return { riskLevel: 'destructive', reason: rule.reason }
    }
  }

  return { riskLevel: 'safe', reason: null }
}

/**
 * Combines a model-supplied risk level with the heuristic verdict.
 * Destructive always wins — the model can raise risk, never lower it.
 */
export function escalateRisk(command: string, modelRisk: RiskLevel | undefined): RiskAssessment {
  const heuristic = classifyRisk(command)
  if (heuristic.riskLevel === 'destructive') return heuristic
  if (modelRisk === 'destructive') {
    return { riskLevel: 'destructive', reason: 'Flagged as destructive by the model' }
  }
  return heuristic
}
