import { supabase } from "../lib/supabase";

export type AppRole = "administrador" | "atencion" | "coordinador" | "guia";

export type CurrentRole = {
  role: AppRole;
  username: string;
  email: string;
  userId: string;
};

const CACHED_ROLE_PREFIX = "checua-offline-role-";
const MAX_OFFLINE_ROLE_AGE = 48 * 60 * 60 * 1000;

async function offlineRole(): Promise<CurrentRole | null> {
  if (!supabase) return null;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user?.id) return null;
  try {
    const raw = localStorage.getItem(CACHED_ROLE_PREFIX + session.user.id);
    if (!raw) return null;
    const value = JSON.parse(raw) as CurrentRole & { savedAt: number };
    if (value.userId !== session.user.id || Date.now() - value.savedAt > MAX_OFFLINE_ROLE_AGE) return null;
    return value;
  } catch { return null; }
}
export async function getCurrentRole(): Promise<CurrentRole | null> {
  if (!supabase) return null;
  if (!navigator.onLine) return offlineRole();
  try {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
      if (userError && /fetch|network|load failed|timeout/i.test(userError.message)) return offlineRole();
      return null;
    }
    const user = userData.user;
    const { data, error } = await supabase
      .from("usuario_roles")
      .select(`user_id, username, role:roles (nombre)`)
      .eq("user_id", user.id).maybeSingle();
    if (error) {
      if (/fetch|network|load failed|timeout/i.test(error.message)) return offlineRole();
      throw error;
    }
    const roleName = (data as any)?.role?.nombre as AppRole | undefined;
    if (!["administrador", "atencion", "coordinador", "guia"].includes(String(roleName))) return null;
    const current: CurrentRole = {
      role: roleName as AppRole, username: String((data as any)?.username ?? ""),
      email: user.email?.trim() || "", userId: user.id,
    };
    try { localStorage.setItem(CACHED_ROLE_PREFIX + user.id, JSON.stringify({ ...current, savedAt: Date.now() })); } catch { /* caché no disponible */ }
    return current;
  } catch (error) {
    if (!navigator.onLine || /fetch|network|load failed|timeout/i.test(String(error))) return offlineRole();
    throw error;
  }
}

export function canAccess(role: AppRole, path: string) {
  if (role === "administrador") return true;
  if (role === "atencion") {
    return ["/app/reservas", "/app/clientes", "/app/control-operativo", "/app/ventas-snacks", "/app/ventas-snacks-enclave"].includes(path);
  }
  if (role === "coordinador") {
    return ["/app/control-operativo", "/app/ventas-snacks", "/app/ventas-snacks-enclave", "/app/inventario-snacks", "/app/accesos-guias", "/app/entrega-efectivo"].includes(path);
  }
  return path === "/app/ventas-snacks" || path === "/app/ventas-snacks-enclave" || path === "/app/inventario-snacks" || path === "/app/entrega-efectivo";
}

export function appRoleLabel(role: AppRole) {
  if (role === "administrador") return "Administrador";
  if (role === "atencion") return "Atención";
  if (role === "coordinador") return "Coordinador";
  return "Guía";
}
