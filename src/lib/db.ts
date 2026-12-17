// src/lib/db.ts
//
// El esquema real de la base de datos ya contiene tablas y columnas que
// todavía no están reflejadas en los tipos generados
// (`announcements`, `notifications`, `friendships`, `conversations`,
// `messages`, `posts`, `membership_status`, `read_at`…).
//
// Los tipos generados no se editan a mano, así que este módulo expone el
// mismo cliente de siempre pero con un esquema flexible: el objeto en tiempo
// de ejecución es idéntico, solo se relaja la comprobación de nombres de
// tabla y columna para que la aplicación compile.
//
// Cuando los tipos generados se regeneren y cubran el esquema completo, se
// puede borrar este archivo y volver a importar desde
// `@/integrations/supabase/client`.
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabase as strictSupabase } from "@/integrations/supabase/client";

export const supabase = strictSupabase as unknown as SupabaseClient<any, "public", any>;
