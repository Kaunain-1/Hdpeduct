<?php
// Public, deployment-local configuration for catalogue image uploads.
// The Supabase values here are publishable (public) values only; never add a
// service_role/secret key to this file.

return [
  'supabase_url' => getenv('SUPABASE_URL') ?: 'https://rndqgrlxrqbkgxeupbev.supabase.co',
  'supabase_publishable_key' => getenv('SUPABASE_PUBLISHABLE_KEY') ?: 'sb_publishable_HybFTf2rPqZ2_9X8XsoRlA_siI6nrqi',
  'allowed_admin_emails' => array_values(array_filter(array_map(
    'trim',
    explode(',', getenv('ADMIN_EMAILS') ?: 'admin@hdpeduct.com')
  ))),
  'max_upload_bytes' => 8 * 1024 * 1024,
];
