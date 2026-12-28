// VS Code en Windows puede abrir la terminal en "c:\", y Vitest falla si la unidad está en minúscula.
import { spawnSync } from 'node:child_process'
const cwd = process.cwd().replace(/^[a-z]:/, (d) => d.toUpperCase())
const { status } = spawnSync(process.execPath, [`${cwd}/node_modules/vitest/vitest.mjs`, 'run', ...process.argv.slice(2)], { cwd, stdio: 'inherit' })
process.exit(status ?? 1)
