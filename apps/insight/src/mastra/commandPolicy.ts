const ALLOWED_WORKSPACE_SCRIPT_PATHS = new Set([
  'skills/predict-attendance/scripts/predict.py',
  'skills/detect-conflict/scripts/detect.py',
]);

type ExecuteCommandArgs = {
  command?: unknown;
  cwd?: unknown;
};

function hasShellMeta(value: string): boolean {
  return /[;&|`$><]/.test(value);
}

function isPlainToken(value: string): boolean {
  return value.length > 0 && !hasShellMeta(value);
}

function areAllowedArgs(tokens: string[]): boolean {
  for (const token of tokens) {
    if (!isPlainToken(token)) return false;
  }
  return true;
}

export function isAllowedWorkspaceCommand(args: ExecuteCommandArgs): boolean {
  const command = typeof args.command === 'string' ? args.command.trim() : '';
  const cwd = typeof args.cwd === 'string' ? args.cwd.trim() : '';

  if (!command) return false;
  if (cwd) return false;
  if (hasShellMeta(command)) return false;

  const tokens = command.split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return false;
  if (tokens[0] !== 'python3') return false;

  const scriptPath = tokens[1] ?? '';
  if (!ALLOWED_WORKSPACE_SCRIPT_PATHS.has(scriptPath)) return false;

  return areAllowedArgs(tokens.slice(2));
}
