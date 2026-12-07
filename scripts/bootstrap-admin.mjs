#!/usr/bin/env node
import { createClient } from "@supabase/supabase-js";

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const email = (process.env.INITIAL_ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.INITIAL_ADMIN_PASSWORD || "";
  const fullName = (process.env.INITIAL_ADMIN_NAME || "System Administrator").trim();

  if (!url || !serviceKey) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
    process.exit(1);
  }
  if (!email || !password || password.length < 10) {
    console.error(
      "Set INITIAL_ADMIN_EMAIL and a strong INITIAL_ADMIN_PASSWORD (minimum 10 characters)."
    );
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Check if user already exists
  const { data: listData } = await supabase.auth.admin.listUsers();
  let user = listData?.users?.find((u) => u.email?.toLowerCase() === email);

  if (!user) {
    const { data: created, error: createErr } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { role: "super_admin", full_name: fullName },
    });
    if (createErr || !created.user) {
      console.error("Failed to create admin auth user:", createErr?.message);
      process.exit(1);
    }
    user = created.user;
    console.log(`Created Supabase Auth user for ${email} (${user.id})`);
  } else {
    console.log(`Using existing Supabase Auth user for ${email} (${user.id})`);
  }

  const { error: adminErr } = await supabase.from("admin_users").upsert(
    {
      user_id: user.id,
      email,
      full_name: fullName,
      admin_role: "super_admin",
      is_active: true,
    },
    { onConflict: "user_id" }
  );

  if (adminErr) {
    console.error("Failed to upsert admin_users:", adminErr.message);
    process.exit(1);
  }

  await supabase.from("user_accounts").upsert(
    {
      id: user.id,
      role: "super_admin",
      is_active: true,
    },
    { onConflict: "id" }
  );

  console.log(`Super Admin provisioned successfully: ${fullName} <${email}>`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
