const schema = 'https'
const projectFolder = 'hotel-backend'

// ── Local development (no branches) ──────────────────────────────────────────
// Uncomment the line below to use your local backend: every request goes to
// localhost and the branch choice is hidden on the login page.
let localApiBase: string | null = null
//localApiBase = 'http://localhost/hotel-backend/public/api'

/** Set when running against localhost; branches are ignored while it's set. */
export const LOCAL_API_BASE: string | null = localApiBase

/**
 * Each branch has its own server. The branch is chosen (mandatory) on the login page
 * and remembered in localStorage, and every API request goes to that branch's server.
 */
export const BRANCHES = [
  { id: 'sisi', label: 'فرع السيسي', host: 'hotel2-backend.nova-suits.com' },
  { id: 'nile', label: 'فرع النيل', host: 'hotel-backend.nova-suits.com' },
] as const

export type BranchId = (typeof BRANCHES)[number]['id']

const BRANCH_STORAGE_KEY = 'branch'

const findBranch = (id: string | null) => BRANCHES.find((b) => b.id === id) ?? null

/** The branch chosen at login, or null if none has been chosen yet. */
export function getSelectedBranch() {
  try {
    return findBranch(localStorage.getItem(BRANCH_STORAGE_KEY))
  } catch {
    return null
  }
}

export function setSelectedBranch(id: BranchId) {
  try {
    localStorage.setItem(BRANCH_STORAGE_KEY, id)
  } catch {
    // storage unavailable — the choice just won't be remembered
  }
}

/** API base for a branch (defaults to the selected one; falls back to the first branch). */
export function getApiBase(branch = getSelectedBranch()) {
  if (LOCAL_API_BASE) return LOCAL_API_BASE
  const host = (branch ?? BRANCHES[0]).host
  return `${schema}://${host}/${projectFolder}/public/api`
}

/**
 * Kept for existing imports. It's the base at page load; requests read the live value
 * through getApiBase() (see the request interceptor in src/api/axios.ts).
 */
export const API_BASE = getApiBase()
