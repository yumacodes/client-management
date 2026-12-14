import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { resources } from './resources'
import { dbConfigured, q } from './lib/db'
import { adminExists } from './lib/auth'
import { SettingsCtx, useAsync, useSession, type Settings } from './lib/hooks'
import { ConfirmProvider, ErrorNote, Loading, ToastProvider } from './components/ui'
import { Layout } from './components/Layout'
import { ReauthHost } from './components/Reauth'
import { Login, NoAdmin, NotConfigured } from './pages/Login'
import { ListPage } from './pages/ListPage'
import { RecordDetail } from './pages/RecordDetail'
import { Dashboard } from './pages/Dashboard'
import { FinanceOverview } from './pages/FinanceOverview'
import { InvoiceEditor, InvoiceView } from './pages/Invoice'
import { Reports } from './pages/Reports'
import { ActivityPage } from './pages/ActivityPage'
import { RemindersPage } from './pages/RemindersPage'
import { SettingsPage } from './pages/SettingsPage'

export function App() {
  if (!dbConfigured) return <NotConfigured />
  return (
    <ToastProvider>
      <ConfirmProvider>
        <Gate />
        <ReauthHost />
      </ConfirmProvider>
    </ToastProvider>
  )
}

function Gate() {
  const user = useSession()
  const exists = useAsync(adminExists, [])
  if (exists.loading && exists.data === undefined) return <Loading label="Connecting…" />
  if (exists.error) return <div className="mx-auto mt-24 max-w-md"><ErrorNote error={`${exists.error} Have you run npm run db:migrate?`} onRetry={exists.reload} /></div>
  if (!exists.data) return <NoAdmin />
  if (!user) return <Login />
  return <Authed />
}

function Authed() {
  const s = useAsync(() => q<Settings>('select * from business_settings limit 1').then((r) => r[0]), [])
  if (!s.data) return s.error ? <div className="mx-auto mt-24 max-w-md"><ErrorNote error={s.error} onRetry={s.reload} /></div> : <Loading />
  const R = resources
  const crud = (key: string) => [
    <Route key={key} path={R[key].path} element={<ListPage resource={R[key]} />} />,
    <Route key={key + ':id'} path={`${R[key].path}/:id`} element={<RecordDetail resource={R[key]} />} />,
  ]
  return (
    <SettingsCtx.Provider value={{ settings: s.data, reload: s.reload }}>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="/finance" element={<FinanceOverview />} />
            <Route path="/finance/invoices" element={<ListPage resource={R.invoices} />} />
            <Route path="/finance/invoices/new" element={<InvoiceEditor />} />
            <Route path="/finance/invoices/:id" element={<InvoiceView />} />
            <Route path="/finance/invoices/:id/edit" element={<InvoiceEditor />} />
            {Object.keys(R).filter((k) => k !== 'invoices').flatMap(crud)}
            <Route path="/reports" element={<Reports />} />
            <Route path="/activity" element={<ActivityPage />} />
            <Route path="/reminders" element={<RemindersPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </SettingsCtx.Provider>
  )
}
