import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from "node:fs"
import {dirname} from "node:path"
import {emptyState, type State} from "./engine.ts"

export function load(file: string): State {
  if (!existsSync(file)) return emptyState()
  const state = JSON.parse(readFileSync(file, "utf8")) as State
  if (state.version !== 1) throw new Error(`${file} has version ${state.version}, this bot reads version 1`)
  return state
}

/** Written to a new file and renamed, so a crash cannot leave half a file. */
export function save(file: string, state: State): void {
  mkdirSync(dirname(file), {recursive: true})
  writeFileSync(`${file}.new`, JSON.stringify(state), {mode: 0o600})
  renameSync(`${file}.new`, file)
}
