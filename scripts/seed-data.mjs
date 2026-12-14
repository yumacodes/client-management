// Demo data generator, shared by scripts/seed.mjs and the SQL test harness.
// db: any client with query(text, params) -> { rows }. Runs inside the caller's transaction.
export async function seedDemo(db, { reset = false, log = console.log } = {}) {
  const day = (offset) => {
    const t = new Date()
    t.setUTCDate(t.getUTCDate() + offset)
    return t.toISOString().slice(0, 10)
  }
  async function ins(table, row) {
    const cols = Object.keys(row)
    const vals = Object.values(row)
    const { rows } = await db.query(
      `insert into ${table} (${cols.join(',')}, is_demo) values (${cols.map((_, i) => `$${i + 1}`).join(',')}, true) returning id`,
      vals,
    )
    return rows[0].id
  }

  const DEMO_TABLES = [
    'documents', 'financial_transactions', 'payments', 'invoice_items', 'invoices', 'tasks', 'maintenance_logs',
    'maintenance_contracts', 'subscriptions', 'service_credentials', 'infrastructure_resources', 'hosting_accounts',
    'domain_events', 'domains', 'deployments', 'applications', 'project_milestones', 'projects',
    'client_communications', 'client_contacts', 'clients', 'providers', 'exchange_rates',
  ]

    await db.query(`select set_config('app.user', 'seed', true)`)

    if (reset) {
      for (const t of DEMO_TABLES) {
        // ledger rows tied to payments are removed by the payment trigger
        if (t === 'financial_transactions') await db.query(`delete from ${t} where is_demo and payment_id is null`)
        else await db.query(`delete from ${t} where is_demo`)
      }
      log('Removed existing demo data.')
    } else {
      const { rows } = await db.query('select count(*)::int n from clients where is_demo')
      if (rows[0].n > 0) {
        return 'exists'
      }
    }

    // ── settings & exchange rates
    await db.query(`update business_settings set business_name = coalesce(nullif(business_name,'My Agency'), 'Mortech Solutions'),
      base_currency = 'USD', default_tax_rate = 7.5, invoice_footer = 'Thank you for your business.'`)
    for (const [from, rate] of [['EUR', 1.08], ['GBP', 1.27], ['NGN', 0.00065], ['CAD', 0.73]]) {
      for (const off of [-365, -180, -30]) {
        await db.query(
          `insert into exchange_rates (from_currency, to_currency, rate, rate_date, source, is_demo) values ($1,'USD',$2,$3,'demo', true)
           on conflict (from_currency, to_currency, rate_date) do nothing`,
          [from, (rate * (1 + off / 9000)).toFixed(6), day(off)],
        )
      }
    }

    // ── providers
    const P = {}
    for (const [name, kind, website] of [
      ['Vercel', 'hosting', 'https://vercel.com'], ['Netlify', 'hosting', 'https://netlify.com'],
      ['DigitalOcean', 'cloud', 'https://digitalocean.com'], ['AWS', 'cloud', 'https://aws.amazon.com'],
      ['Cloudflare', 'dns', 'https://cloudflare.com'], ['Render', 'hosting', 'https://render.com'],
      ['Railway', 'hosting', 'https://railway.app'], ['Hostinger', 'hosting', 'https://hostinger.com'],
      ['Namecheap', 'registrar', 'https://namecheap.com'], ['GoDaddy', 'registrar', 'https://godaddy.com'],
      ['Porkbun', 'registrar', 'https://porkbun.com'], ['Neon', 'database', 'https://neon.tech'],
      ['GitHub', 'git', 'https://github.com'], ['Resend', 'email', 'https://resend.com'],
      ['Google Workspace', 'email', 'https://workspace.google.com'], ['Stripe', 'payments', 'https://stripe.com'],
      ['Figma', 'saas', 'https://figma.com'], ['JetBrains', 'saas', 'https://jetbrains.com'],
    ]) {
      const existing = await db.query('select id from providers where name = $1', [name])
      P[name] = existing.rows[0]?.id ?? (await ins('providers', { name, kind, website }))
    }

    // ── clients
    const C = {}
    const clients = [
      ['harbor', 'Harbor & Pine Coffee Co.', 'Harbor & Pine LLC', 'Maya Okafor', 'maya@harborpine.co', '+1 503 555 0142', 'Portland, OR', 'United States', 'Food & beverage', 'small_business', 'active', 'email', -720],
      ['lumen', 'Lumen Health Clinics', 'Lumen Health Group Inc.', 'Dr. Ethan Brooks', 'ethan.brooks@lumenhealth.com', '+1 312 555 0199', 'Chicago, IL', 'United States', 'Healthcare', 'corporate', 'active', 'email', -540],
      ['northwind', 'Northwind Logistics', 'Northwind Freight GmbH', 'Lena Vogel', 'l.vogel@northwind-freight.de', '+49 30 5550 1234', 'Berlin', 'Germany', 'Logistics', 'corporate', 'active', 'slack', -400],
      ['brightpath', 'BrightPath Academy', 'BrightPath Education Trust', 'Samuel Adeyemi', 'samuel@brightpath.academy', '+234 803 555 0101', 'Lagos', 'Nigeria', 'Education', 'organization', 'active', 'whatsapp', -365],
      ['stackly', 'Stackly', 'Stackly Labs Ltd', 'Priya Raman', 'priya@stackly.io', '+44 20 5550 8822', 'London', 'United Kingdom', 'Software', 'startup', 'active', 'slack', -300],
      ['greenleaf', 'Greenleaf Landscaping', null, 'Tom Becker', 'tom@greenleaflandscaping.ca', '+1 604 555 0177', 'Vancouver, BC', 'Canada', 'Home services', 'small_business', 'inactive', 'phone', -650],
      ['ava', 'Ava Martinez Photography', null, 'Ava Martinez', 'hello@avamartinez.photo', '+1 415 555 0133', 'San Francisco, CA', 'United States', 'Creative', 'individual', 'active', 'email', -200],
      ['civic', 'Civic Voices Foundation', 'Civic Voices NGO', 'Grace Mensah', 'grace@civicvoices.org', '+1 202 555 0188', 'Washington, DC', 'United States', 'Non-profit', 'organization', 'prospect', 'email', -20],
      ['ferro', 'Ferro Auto Parts', 'Ferro Distribution Ltd', 'Marco Ferraro', 'marco@ferroparts.co.uk', '+44 161 555 0144', 'Manchester', 'United Kingdom', 'Retail', 'small_business', 'active', 'email', -150],
    ]
    for (const [k, name, business_name, contact_person, email, phone, address, country, industry, category, status, communication_pref, on] of clients) {
      C[k] = await ins('clients', {
        name, business_name, contact_person, email, phone, address, country, industry, category, status, communication_pref,
        website: `https://${email.split('@')[1]}`, onboarded_on: day(on),
        notes: `Primary contact prefers ${communication_pref}.`,
      })
      await ins('client_contacts', { client_id: C[k], name: contact_person, role: 'Primary contact', email, phone, is_primary: true })
    }
    await ins('client_contacts', { client_id: C.lumen, name: 'Rachel Kim', role: 'IT Manager', email: 'rachel.kim@lumenhealth.com' })
    await ins('client_contacts', { client_id: C.northwind, name: 'Jonas Weber', role: 'Finance', email: 'j.weber@northwind-freight.de' })
    for (const [c, channel, subject, off] of [
      ['harbor', 'meeting', 'Kickoff: online ordering', -60], ['lumen', 'email', 'Patient portal security review', -12],
      ['northwind', 'slack', 'Fleet tracker API rate limits', -5], ['brightpath', 'whatsapp', 'Term results upload issue', -3],
      ['stackly', 'meeting', 'Sprint review — billing module', -9], ['civic', 'phone', 'Discovery call: donation site', -18],
    ]) await ins('client_communications', { client_id: C[c], channel, subject, summary: 'Notes captured after the conversation.', occurred_at: day(off) })

    // ── projects
    const PR = {}
    const projects = [
      ['harbor_web', 'harbor', 'Harbor & Pine website redesign', 'business_website', 'completed', 'medium', -420, -360, -365, 4200, 'USD', 900, 100],
      ['harbor_order', 'harbor', 'Online ordering & loyalty', 'ecommerce', 'in_progress', 'high', -60, 25, null, 9800, 'USD', 2600, 55],
      ['lumen_portal', 'lumen', 'Patient portal', 'web_app', 'in_progress', 'urgent', -150, 12, null, 38000, 'USD', 9000, 72],
      ['lumen_site', 'lumen', 'Clinic locations site', 'business_website', 'completed', 'medium', -500, -430, -428, 7500, 'USD', 1500, 100],
      ['nw_tracker', 'northwind', 'Fleet tracking dashboard', 'management_system', 'under_review', 'high', -200, -2, null, 24000, 'EUR', 7000, 90],
      ['nw_api', 'northwind', 'Shipment status API', 'api', 'completed', 'medium', -380, -300, -310, 12000, 'EUR', 3000, 100],
      ['bp_lms', 'brightpath', 'Student results portal', 'management_system', 'awaiting_feedback', 'high', -120, 6, null, 6500, 'USD', 1800, 80],
      ['stackly_saas', 'stackly', 'Stackly billing module', 'saas', 'in_progress', 'high', -90, 45, null, 18000, 'GBP', 5000, 40],
      ['stackly_mkt', 'stackly', 'Marketing site', 'business_website', 'completed', 'low', -280, -240, -235, 3500, 'GBP', 600, 100],
      ['greenleaf_site', 'greenleaf', 'Greenleaf quote-request site', 'business_website', 'on_hold', 'low', -260, -150, null, 2800, 'CAD', 500, 35],
      ['ava_portfolio', 'ava', 'Portfolio & booking site', 'business_website', 'planning', 'medium', -7, 40, null, 2400, 'USD', 300, 5],
      ['ferro_shop', 'ferro', 'Parts catalogue & shop', 'ecommerce', 'in_progress', 'medium', -110, 30, null, 14500, 'GBP', 4200, 60],
      ['civic_site', 'civic', 'Donation & campaigns site', 'business_website', 'planning', 'medium', 10, 90, null, 8000, 'USD', 1500, 0],
    ]
    for (const [k, c, name, category, status, priority, s, due, done, price, currency, est, progress] of projects) {
      PR[k] = await ins('projects', {
        client_id: C[c], name, category, status, priority, start_date: day(s), due_date: day(due),
        completed_on: done === null ? null : day(done), price, currency, estimated_cost: est, progress,
        assignee: 'Owner', description: `${name} for ${clients.find((x) => x[0] === c)[1]}.`,
        deliverables: 'Source code, deployment, handover documentation',
      })
      const ms = ['Discovery & design', 'Core build', 'QA & launch']
      for (let i = 0; i < ms.length; i++) {
        const doneMs = progress >= (i + 1) * 33
        await ins('project_milestones', {
          project_id: PR[k], title: ms[i], sort_order: i, due_date: day(s + Math.round(((due - s) * (i + 1)) / 3)),
          status: doneMs ? 'completed' : i === Math.floor(progress / 33) ? 'in_progress' : 'pending',
          completed_on: doneMs ? day(s + Math.round(((due - s) * (i + 1)) / 3)) : null,
        })
      }
    }

    // ── applications + deployments
    const A = {}
    const apps = [
      ['harbor_site', 'harbor', 'harbor_web', 'Harbor & Pine website', 'website', 'https://harborpine.co', null, 'Astro', null, null, 'Vercel', 'production', '2.1.0'],
      ['harbor_shop', 'harbor', 'harbor_order', 'Harbor & Pine ordering', 'ecommerce', 'https://order.harborpine.co', 'https://staging.order.harborpine.co', 'React + Vite', 'Node.js', 'Neon Postgres', 'Vercel', 'staging', '0.8.0'],
      ['lumen_portal', 'lumen', 'lumen_portal', 'Lumen patient portal', 'web_app', 'https://portal.lumenhealth.com', 'https://staging-portal.lumenhealth.com', 'React', 'Node.js / Express', 'PostgreSQL (RDS)', 'AWS', 'staging', '1.0.0-rc.3'],
      ['lumen_site', 'lumen', 'lumen_site', 'Lumen locations site', 'website', 'https://lumenhealth.com', null, 'Next.js', null, null, 'Vercel', 'production', '3.4.2'],
      ['nw_dash', 'northwind', 'nw_tracker', 'Northwind fleet dashboard', 'dashboard', 'https://fleet.northwind-freight.de', 'https://staging.fleet.northwind-freight.de', 'React', 'Node.js', 'PostgreSQL', 'DigitalOcean', 'staging', '1.2.0'],
      ['nw_api', 'northwind', 'nw_api', 'Northwind shipment API', 'api', 'https://api.northwind-freight.de', null, null, 'Node.js / Fastify', 'PostgreSQL', 'DigitalOcean', 'production', '4.0.1'],
      ['bp_portal', 'brightpath', 'bp_lms', 'BrightPath results portal', 'web_app', 'https://results.brightpath.academy', null, 'React', 'PHP / Laravel', 'MySQL', 'Hostinger', 'production', '1.5.0'],
      ['stackly_app', 'stackly', 'stackly_saas', 'Stackly app', 'saas', 'https://app.stackly.io', 'https://staging.stackly.io', 'React + Vite', 'Node.js', 'Neon Postgres', 'Railway', 'development', '0.4.0'],
      ['stackly_site', 'stackly', 'stackly_mkt', 'Stackly marketing site', 'website', 'https://stackly.io', null, 'Astro', null, null, 'Netlify', 'production', '1.3.0'],
      ['greenleaf_site', 'greenleaf', 'greenleaf_site', 'Greenleaf website', 'website', 'https://greenleaflandscaping.ca', null, 'WordPress', 'PHP', 'MySQL', 'Hostinger', 'maintenance', '1.0.0'],
      ['ferro_shop', 'ferro', 'ferro_shop', 'Ferro parts shop', 'ecommerce', 'https://shop.ferroparts.co.uk', 'https://staging.ferroparts.co.uk', 'React', 'Node.js', 'Neon Postgres', 'Render', 'staging', '0.9.2'],
    ]
    for (const [k, c, p, name, app_type, prod, staging, fe, be, dbt, platform, status, version] of apps) {
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
      A[k] = await ins('applications', {
        client_id: C[c], project_id: PR[p], name, app_type, production_url: prod, staging_url: staging,
        frontend_tech: fe, backend_tech: be, database_tech: dbt,
        tech_stack: [fe, be, dbt].filter(Boolean).join(', '),
        repo_url: `https://github.com/mortech-dev/${slug}`, git_provider: 'github', repo_branch: 'main',
        deployment_platform: platform, first_deployed_on: day(-200), last_deployed_on: day(-Math.floor(Math.random() * 20) - 1),
        current_version: version, status, description: `${name} (${app_type.replace('_', ' ')}).`,
      })
      const v = version.split('.')
      for (let i = 0; i < 2; i++) {
        await ins('deployments', {
          application_id: A[k], version: i === 0 ? version : `${v[0]}.${Math.max(0, Number(v[1]) - 1)}.0`,
          environment: i === 0 && status !== 'production' ? 'staging' : 'production', platform,
          commit_ref: Math.random().toString(16).slice(2, 9), deployed_at: day(-(i * 25 + 2)),
          status: 'success', notes: i === 0 ? 'Latest release' : 'Previous release',
        })
      }
    }

    // ── domains
    const D = {}
    const domains = [
      ['harborpine.co', 'harbor', 'harbor_site', 'Namecheap', 'Cloudflare', -720, 21, 12.98, true],
      ['lumenhealth.com', 'lumen', 'lumen_site', 'GoDaddy', 'Cloudflare', -2000, 160, 21.99, true],
      ['northwind-freight.de', 'northwind', 'nw_api', 'Namecheap', 'Cloudflare', -1500, 9, 14.5, false],
      ['brightpath.academy', 'brightpath', 'bp_portal', 'Namecheap', 'Namecheap', -360, -4, 29.98, false],
      ['stackly.io', 'stackly', 'stackly_site', 'Porkbun', 'Cloudflare', -500, 230, 39.0, true],
      ['stackly.app', 'stackly', 'stackly_app', 'Porkbun', 'Cloudflare', -300, 65, 14.0, true],
      ['greenleaflandscaping.ca', 'greenleaf', 'greenleaf_site', 'GoDaddy', 'GoDaddy', -650, 28, 18.99, false],
      ['avamartinez.photo', 'ava', null, 'Porkbun', 'Cloudflare', -30, 335, 24.0, true],
      ['ferroparts.co.uk', 'ferro', 'ferro_shop', 'Namecheap', 'Cloudflare', -150, 215, 9.98, true],
      ['harborpine.coffee', 'harbor', 'harbor_shop', 'Namecheap', 'Cloudflare', -60, 305, 36.98, false],
      ['lumenclinics.org', 'lumen', null, 'GoDaddy', 'GoDaddy', -800, -40, 19.99, false],
    ]
    for (const [name, c, a, reg, dns, regOn, exp, cost, auto] of domains) {
      D[name] = await ins('domains', {
        name, client_id: C[c], application_id: a ? A[a] : null, registrar_id: P[reg], dns_provider_id: P[dns],
        registrar_account: 'agency account', registered_on: day(regOn), expires_on: day(exp),
        registration_cost: cost, renewal_cost: cost, currency: 'USD', auto_renew: auto,
        nameservers: dns === 'Cloudflare' ? 'ada.ns.cloudflare.com, bob.ns.cloudflare.com' : `ns1.${reg.toLowerCase()}.com, ns2.${reg.toLowerCase()}.com`,
        ssl_status: exp < 0 ? 'expired' : 'active', ssl_expires_on: day(Math.min(exp, 60)),
        dns_notes: 'A/CNAME records point at the hosting platform; MX on Google Workspace.',
      })
      await ins('domain_events', { domain_id: D[name], event_type: 'registered', event_date: day(regOn), amount: cost, currency: 'USD' })
      if (regOn < -365) await ins('domain_events', { domain_id: D[name], event_type: 'renewed', event_date: day(exp - 365), amount: cost, currency: 'USD' })
    }
    await ins('domain_events', { domain_id: D['ferroparts.co.uk'], event_type: 'transferred_in', event_date: day(-150), from_registrar: 'GoDaddy', to_registrar: 'Namecheap', notes: 'Moved from client-owned GoDaddy account.' })

    // ── hosting accounts & infrastructure
    const H = {}
    const hosting = [
      ['vercel_pro', null, 'Vercel', 'Agency Vercel Pro', 'Pro', 'paas', 'monthly', 20, 'USD', 6, 'agency'],
      ['aws_lumen', 'lumen', 'AWS', 'Lumen AWS account', 'Pay as you go', 'serverless', 'usage', 340, 'USD', 5, 'client'],
      ['do_nw', 'northwind', 'DigitalOcean', 'Northwind droplets', '2× 4GB droplets', 'vps', 'monthly', 48, 'USD', 11, 'agency'],
      ['hostinger', null, 'Hostinger', 'Hostinger Business', 'Business Web Hosting', 'shared', 'annual', 5.99, 'USD', 40, 'agency'],
      ['railway', 'stackly', 'Railway', 'Stackly Railway', 'Pro', 'container', 'monthly', 25, 'USD', 3, 'client'],
      ['netlify', null, 'Netlify', 'Agency Netlify', 'Starter', 'static', 'free', 0, 'USD', null, 'agency'],
      ['render_ferro', 'ferro', 'Render', 'Ferro Render', 'Starter', 'paas', 'monthly', 19, 'USD', 17, 'agency'],
      ['neon', null, 'Neon', 'Agency Neon', 'Launch', 'serverless', 'monthly', 19, 'USD', 8, 'agency'],
    ]
    for (const [k, c, prov, name, plan, hosting_type, billing_cycle, cost, currency, next, billed_to] of hosting) {
      H[k] = await ins('hosting_accounts', {
        name, client_id: c ? C[c] : null, provider_id: P[prov], plan, hosting_type, billing_cycle, monthly_cost: cost,
        currency, next_billing_on: next === null ? null : day(next), billed_to, account_login: 'ops@mortech.dev',
        dashboard_url: `https://${prov.toLowerCase().replace(/\s/g, '')}.com/dashboard`,
      })
    }
    const infra = [
      ['harbor_site', 'vercel_pro', 'Vercel', 'hosting', 'production', null, 'iad1', 0],
      ['harbor_site', null, 'Cloudflare', 'dns', 'production', null, null, 0],
      ['harbor_shop', 'vercel_pro', 'Vercel', 'hosting', 'staging', null, 'iad1', 0],
      ['harbor_shop', 'neon', 'Neon', 'database', 'production', null, 'aws-us-east-2', 0],
      ['lumen_portal', 'aws_lumen', 'AWS', 'hosting', 'production', null, 'us-east-1', 180],
      ['lumen_portal', 'aws_lumen', 'AWS', 'database', 'production', null, 'us-east-1', 120],
      ['lumen_portal', 'aws_lumen', 'AWS', 'storage', 'production', null, 'us-east-1', 40],
      ['nw_dash', 'do_nw', 'DigitalOcean', 'server', 'production', '164.90.12.44', 'fra1', 24],
      ['nw_api', 'do_nw', 'DigitalOcean', 'server', 'production', '164.90.12.45', 'fra1', 24],
      ['nw_api', null, 'Cloudflare', 'cdn', 'production', null, null, 0],
      ['bp_portal', 'hostinger', 'Hostinger', 'hosting', 'production', '185.212.70.10', 'eu', 0],
      ['stackly_app', 'railway', 'Railway', 'hosting', 'development', null, 'us-west', 25],
      ['stackly_app', 'neon', 'Neon', 'database', 'development', null, 'aws-eu-west-2', 0],
      ['stackly_site', 'netlify', 'Netlify', 'hosting', 'production', null, null, 0],
      ['ferro_shop', 'render_ferro', 'Render', 'hosting', 'staging', null, 'frankfurt', 19],
      ['ferro_shop', null, 'Resend', 'email', 'production', null, null, 0],
    ]
    for (const [a, h, prov, role, environment, ip, region, cost] of infra) {
      await ins('infrastructure_resources', {
        name: `${apps.find((x) => x[0] === a)[3]} · ${role}`, application_id: A[a], hosting_account_id: h ? H[h] : null,
        provider_id: P[prov], role, environment, ip_address: ip, region, monthly_cost: cost, currency: 'USD',
        operating_system: ip ? 'Ubuntu 24.04 LTS' : null, resources: ip ? '2 vCPU / 4 GB RAM / 80 GB SSD' : null,
      })
    }

    // ── credentials (no secrets: the vault key does not exist until the admin is set up)
    for (const [name, category, c, a, prov, login, user] of [
      ['Namecheap agency account', 'registrar', null, null, 'Namecheap', 'https://www.namecheap.com/myaccount/login/', 'mortechdev'],
      ['Vercel team', 'hosting', null, null, 'Vercel', 'https://vercel.com/login', 'ops@mortech.dev'],
      ['Lumen AWS IAM (deploy)', 'cloud', 'lumen', 'lumen_portal', 'AWS', 'https://signin.aws.amazon.com', 'mortech-deploy'],
      ['Northwind droplet SSH', 'server', 'northwind', 'nw_api', 'DigitalOcean', null, 'deploy'],
      ['Cloudflare agency', 'dns', null, null, 'Cloudflare', 'https://dash.cloudflare.com/login', 'ops@mortech.dev'],
      ['BrightPath cPanel', 'hosting', 'brightpath', 'bp_portal', 'Hostinger', 'https://hpanel.hostinger.com', 'brightpath'],
      ['Greenleaf WordPress admin', 'cms_admin', 'greenleaf', 'greenleaf_site', null, 'https://greenleaflandscaping.ca/wp-admin', 'admin_gl'],
      ['Stackly Neon project', 'database', 'stackly', 'stackly_app', 'Neon', 'https://console.neon.tech', 'stackly_owner'],
      ['Ferro Stripe (test)', 'payments', 'ferro', 'ferro_shop', 'Stripe', 'https://dashboard.stripe.com/login', 'marco@ferroparts.co.uk'],
      ['Harbor Resend API', 'api', 'harbor', 'harbor_shop', 'Resend', 'https://resend.com/login', 'ops@mortech.dev'],
    ]) {
      await ins('service_credentials', {
        name, category, client_id: c ? C[c] : null, application_id: a ? A[a] : null, provider_id: prov ? P[prov] : null,
        login_url: login, username: user, notes: 'Demo record. Add the real secret from the vault screen.',
      })
    }

    // ── maintenance contracts
    const M = {}
    for (const [k, c, a, name, type, s, e, freq, fee, cur, status] of [
      ['harbor', 'harbor', 'harbor_site', 'Harbor & Pine care plan', 'maintenance', -360, 5, 'monthly', 150, 'USD', 'active'],
      ['lumen', 'lumen', 'lumen_site', 'Lumen security & updates', 'security', -420, 310, 'monthly', 600, 'USD', 'active'],
      ['nw', 'northwind', 'nw_api', 'Northwind API support', 'support', -300, 65, 'quarterly', 1800, 'EUR', 'active'],
      ['bp', 'brightpath', 'bp_portal', 'BrightPath hosting management', 'hosting_management', -360, 20, 'annual', 900, 'USD', 'active'],
      ['gl', 'greenleaf', 'greenleaf_site', 'Greenleaf WordPress care', 'maintenance', -600, -235, 'monthly', 80, 'CAD', 'expired'],
      ['stackly', 'stackly', 'stackly_site', 'Stackly retainer', 'retainer', -200, 165, 'monthly', 1200, 'GBP', 'active'],
    ]) {
      M[k] = await ins('maintenance_contracts', {
        name, client_id: C[c], application_id: A[a], contract_type: type, start_date: day(s), end_date: day(e),
        renewal_date: day(e), billing_frequency: freq, fee, currency: cur, status,
        scope: 'Core/plugin updates, uptime monitoring, monthly backups, up to 3 hours of changes per month.',
      })
      for (const [off, category, description] of [[-40, 'update', 'Dependency and security updates'], [-10, 'backup', 'Verified backup restore']]) {
        if (status === 'active') await ins('maintenance_logs', { contract_id: M[k], performed_on: day(off), category, description, hours: 1.5 })
      }
    }

    // ── tasks
    for (const [title, c, p, category, priority, status, due] of [
      ['Finalize checkout flow', 'harbor', 'harbor_order', 'development', 'high', 'in_progress', 4],
      ['Loyalty points rules sign-off', 'harbor', 'harbor_order', 'client', 'medium', 'pending', 9],
      ['Pen-test remediation', 'lumen', 'lumen_portal', 'development', 'urgent', 'in_progress', 2],
      ['HIPAA logging review', 'lumen', 'lumen_portal', 'admin', 'high', 'pending', 8],
      ['Address review feedback on route view', 'northwind', 'nw_tracker', 'development', 'high', 'pending', -1],
      ['Renew brightpath.academy', 'brightpath', null, 'infrastructure', 'urgent', 'pending', -3],
      ['Upload sample results CSV', 'brightpath', 'bp_lms', 'client', 'medium', 'pending', 5],
      ['Stripe webhook retries', 'stackly', 'stackly_saas', 'development', 'high', 'in_progress', 12],
      ['Plan usage-based pricing tables', 'stackly', 'stackly_saas', 'design', 'medium', 'pending', 20],
      ['Collect brand assets', 'ava', 'ava_portfolio', 'client', 'medium', 'pending', 7],
      ['Product import from supplier feed', 'ferro', 'ferro_shop', 'development', 'high', 'in_progress', 10],
      ['Send discovery proposal', 'civic', 'civic_site', 'client', 'high', 'pending', 3],
      ['Monthly backup verification', 'lumen', null, 'maintenance', 'medium', 'completed', -6],
      ['Migrate Greenleaf to PHP 8.3', 'greenleaf', null, 'maintenance', 'low', 'cancelled', -60],
      ['Launch Harbor website', 'harbor', 'harbor_web', 'development', 'high', 'completed', -365],
      ['Quarterly tax filing prep', null, null, 'billing', 'high', 'pending', 14],
    ]) {
      await ins('tasks', {
        title, client_id: c ? C[c] : null, project_id: p ? PR[p] : null, category, priority, status, due_date: day(due),
        assignee: 'Owner', completed_at: status === 'completed' ? day(due) : null,
      })
    }

    // ── invoices, items, payments
    let n = 0
    async function invoice({ c, p, issue, due, cur, status = 'sent', items, tax = 0, discount, pays = [], contract }) {
      n += 1
      const id = await ins('invoices', {
        number: `DEMO-${String(n).padStart(4, '0')}`, client_id: C[c], project_id: p ? PR[p] : null, contract_id: contract ? M[contract] : null,
        issue_date: day(issue), due_date: day(due), currency: cur, status, tax_rate: tax,
        discount_type: discount ? discount[0] : 'none', discount_value: discount ? discount[1] : 0,
        sent_at: status === 'sent' ? day(issue) : null, terms: 'Payment due within the stated terms.',
      })
      for (let i = 0; i < items.length; i++) {
        await ins('invoice_items', { invoice_id: id, description: items[i][0], quantity: items[i][1], unit_price: items[i][2], sort_order: i })
      }
      for (const [amount, off, method, category] of pays) {
        await ins('payments', {
          invoice_id: id, client_id: C[c], project_id: p ? PR[p] : null, amount, currency: cur, paid_on: day(off),
          method, reference: `TX-${Math.random().toString(36).slice(2, 8).toUpperCase()}`, category: category ?? 'project_payment',
        })
      }
    }
    await invoice({ c: 'harbor', p: 'harbor_web', issue: -400, due: -386, cur: 'USD', items: [['Website redesign — full', 1, 4200]], pays: [[4200, -390, 'bank_transfer']] })
    await invoice({ c: 'harbor', p: 'harbor_order', issue: -55, due: -41, cur: 'USD', items: [['Online ordering — deposit (40%)', 1, 3920]], pays: [[3920, -45, 'stripe']] })
    await invoice({ c: 'harbor', issue: -20, due: -6, cur: 'USD', contract: 'harbor', items: [['Care plan — monthly', 1, 150]], pays: [[150, -8, 'card', 'maintenance']] })
    await invoice({ c: 'lumen', p: 'lumen_site', issue: -460, due: -430, cur: 'USD', tax: 7.5, items: [['Locations site build', 1, 7500]], pays: [[8062.5, -432, 'bank_transfer']] })
    await invoice({ c: 'lumen', p: 'lumen_portal', issue: -140, due: -110, cur: 'USD', tax: 7.5, items: [['Patient portal — milestone 1', 1, 12000], ['Security architecture review', 12, 150]], pays: [[14835, -115, 'bank_transfer']] })
    await invoice({ c: 'lumen', p: 'lumen_portal', issue: -40, due: -10, cur: 'USD', tax: 7.5, items: [['Patient portal — milestone 2', 1, 12000]], pays: [[6000, -12, 'bank_transfer']] })
    await invoice({ c: 'northwind', p: 'nw_api', issue: -320, due: -290, cur: 'EUR', items: [['Shipment API', 1, 12000]], pays: [[12000, -295, 'bank_transfer']] })
    await invoice({ c: 'northwind', p: 'nw_tracker', issue: -150, due: -120, cur: 'EUR', items: [['Fleet dashboard — 50% deposit', 1, 12000]], pays: [[12000, -125, 'bank_transfer']] })
    await invoice({ c: 'northwind', p: 'nw_tracker', issue: -5, due: 25, cur: 'EUR', items: [['Fleet dashboard — final 50%', 1, 12000]] })
    await invoice({ c: 'brightpath', p: 'bp_lms', issue: -100, due: -86, cur: 'USD', items: [['Results portal — deposit', 1, 3250]], pays: [[3250, -90, 'bank_transfer']] })
    await invoice({ c: 'brightpath', issue: -35, due: -21, cur: 'USD', contract: 'bp', items: [['Annual hosting management', 1, 900]], pays: [[400, -25, 'mobile_money', 'hosting_management']] })
    await invoice({ c: 'stackly', p: 'stackly_mkt', issue: -250, due: -236, cur: 'GBP', items: [['Marketing site', 1, 3500]], pays: [[3500, -238, 'bank_transfer']] })
    await invoice({ c: 'stackly', p: 'stackly_saas', issue: -80, due: -66, cur: 'GBP', items: [['Billing module — sprint 1–2', 2, 3000]], pays: [[6000, -68, 'bank_transfer']] })
    await invoice({ c: 'stackly', p: 'stackly_saas', issue: -12, due: 2, cur: 'GBP', items: [['Billing module — sprint 3', 1, 3000]] })
    await invoice({ c: 'ferro', p: 'ferro_shop', issue: -100, due: -86, cur: 'GBP', items: [['Shop — deposit', 1, 5800]], discount: ['percent', 5], pays: [[5510, -88, 'bank_transfer']] })
    await invoice({ c: 'greenleaf', p: 'greenleaf_site', issue: -240, due: -226, cur: 'CAD', items: [['Website — deposit', 1, 1400]], pays: [[1400, -230, 'cheque']] })
    await invoice({ c: 'ava', p: 'ava_portfolio', issue: -2, due: 12, cur: 'USD', status: 'draft', items: [['Portfolio site — deposit', 1, 1200]] })
    await invoice({ c: 'greenleaf', issue: -300, due: -286, cur: 'CAD', status: 'cancelled', items: [['SEO add-on (cancelled)', 1, 450]] })

    // ── subscriptions
    const S = {}
    for (const [k, name, prov, category, cost, cycle, next] of [
      ['vercel', 'Vercel Pro', 'Vercel', 'hosting', 20, 'monthly', 6],
      ['gws', 'Google Workspace (2 seats)', 'Google Workspace', 'email', 14.4, 'monthly', 12],
      ['github', 'GitHub Team', 'GitHub', 'software', 8, 'monthly', 19],
      ['figma', 'Figma Professional', 'Figma', 'design', 180, 'annual', 50],
      ['jetbrains', 'JetBrains All Products', 'JetBrains', 'software', 289, 'annual', 11],
      ['neon', 'Neon Launch', 'Neon', 'infrastructure', 19, 'monthly', 8],
      ['resend', 'Resend Pro', 'Resend', 'api', 20, 'monthly', 22],
      ['do', 'DigitalOcean droplets', 'DigitalOcean', 'infrastructure', 48, 'monthly', 11],
    ]) {
      S[k] = await ins('subscriptions', { name, provider_id: P[prov], category, cost, currency: 'USD', billing_cycle: cycle, next_renewal_on: day(next), auto_renew: true })
    }

    // ── expense ledger (12 months of recurring costs + one-offs)
    for (let m = 11; m >= 0; m--) {
      const off = -m * 30 - 3
      for (const [desc, cat, amount, sub] of [
        ['Vercel Pro', 'hosting', 20, 'vercel'], ['Google Workspace', 'software', 14.4, 'gws'], ['GitHub Team', 'software', 8, 'github'],
        ['DigitalOcean droplets', 'infrastructure', 48, 'do'], ['Neon Launch', 'infrastructure', 19, 'neon'], ['Resend Pro', 'api', 20, 'resend'],
      ]) {
        await ins('financial_transactions', { kind: 'expense', category: cat, description: desc, amount, currency: 'USD', occurred_on: day(off), method: 'card', subscription_id: S[sub] })
      }
    }
    for (const [desc, cat, amount, cur, off, c, p] of [
      ['JetBrains All Products renewal', 'software', 289, 'USD', -354, null, null],
      ['Figma Professional renewal', 'software', 180, 'USD', -315, null, null],
      ['Contract designer — Harbor ordering UI', 'contractor', 1200, 'USD', -40, 'harbor', 'harbor_order'],
      ['Contract QA — Lumen portal', 'contractor', 2400, 'USD', -30, 'lumen', 'lumen_portal'],
      ['Pen-test vendor — Lumen portal', 'contractor', 3500, 'USD', -20, 'lumen', 'lumen_portal'],
      ['Map tiles API — Northwind', 'api', 180, 'EUR', -60, 'northwind', 'nw_tracker'],
      ['Freelance backend dev — Northwind', 'contractor', 4000, 'EUR', -100, 'northwind', 'nw_tracker'],
      ['Stock photography — Ferro', 'other_expense', 120, 'GBP', -70, 'ferro', 'ferro_shop'],
      ['Domain registrations (batch)', 'domain_registration', 74.94, 'USD', -60, null, null],
      ['Accounting software', 'software', 300, 'USD', -200, null, null],
      ['Laptop repair', 'office', 260, 'USD', -140, null, null],
    ]) {
      await ins('financial_transactions', { kind: 'expense', category: cat, description: desc, amount, currency: cur, occurred_on: day(off), method: 'card', client_id: c ? C[c] : null, project_id: p ? PR[p] : null })
    }
    await ins('financial_transactions', { kind: 'expense', category: 'domain_renewal', description: 'Renewal lumenclinics.org (failed card)', amount: 19.99, currency: 'USD', occurred_on: day(-41), status: 'failed', client_id: C.lumen, domain_id: D['lumenclinics.org'] })

    // ── documents (links to external storage)
    for (const [title, category, c, p, file] of [
      ['Harbor ordering proposal', 'proposal', 'harbor', 'harbor_order', 'harbor-ordering-proposal.pdf'],
      ['Lumen portal SOW', 'contract', 'lumen', 'lumen_portal', 'lumen-portal-sow.pdf'],
      ['Lumen portal architecture', 'architecture', 'lumen', 'lumen_portal', 'lumen-architecture.png'],
      ['Northwind API reference', 'technical', 'northwind', 'nw_api', 'northwind-api-v4.md'],
      ['Northwind deploy runbook', 'deployment', 'northwind', 'nw_tracker', 'deploy-runbook.md'],
      ['BrightPath requirements', 'requirements', 'brightpath', 'bp_lms', 'brightpath-requirements.docx'],
      ['Stackly billing spec', 'technical', 'stackly', 'stackly_saas', 'billing-spec.pdf'],
      ['Lumen maintenance report (last month)', 'maintenance_report', 'lumen', null, 'lumen-maint-report.pdf'],
    ]) {
      await ins('documents', { title, category, client_id: C[c], project_id: p ? PR[p] : null, file_name: file, url: `https://drive.example.com/demo/${file}` })
    }

    return 'seeded'
}
