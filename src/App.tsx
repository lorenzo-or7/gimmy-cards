import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { ROUTER_BASE } from '@/lib/paths'
import { MotionConfig } from 'motion/react'
import { AuthProvider, BackendProvider, ThemeProvider, ToastProvider, useAuth } from '@/app/providers'
import { Spinner } from '@/components/ui'
import { Splash } from '@/components/layout/Splash'
import StoreLayout from '@/pages/store/StoreLayout'
import StoreHome from '@/pages/store/Home'

const AppLayout = lazy(() => import('@/app/AppLayout'))
const Dashboard = lazy(() => import('@/pages/Dashboard'))
const QuickEntry = lazy(() => import('@/pages/stock/QuickEntry'))
const SealedNew = lazy(() => import('@/pages/stock/SealedNew'))
const Listings = lazy(() => import('@/pages/Listings'))
const Catalog = lazy(() => import('@/pages/store/Catalog'))
const Product = lazy(() => import('@/pages/store/Product'))
const CartPage = lazy(() => import('@/pages/store/Cart'))
const Raffles = lazy(() => import('@/pages/store/Raffles'))
const StoreNotFound = lazy(() => import('@/pages/store/NotFound'))

const Login = lazy(() => import('@/pages/auth/Login'))
const Forgot = lazy(() => import('@/pages/auth/Forgot'))
const ResetPassword = lazy(() => import('@/pages/auth/ResetPassword'))
const NoAccess = lazy(() => import('@/pages/auth/NoAccess'))
const Privacy = lazy(() => import('@/pages/Privacy'))
const Stock = lazy(() => import('@/pages/stock/Stock'))
const CardNew = lazy(() => import('@/pages/stock/CardNew'))
const CardDetail = lazy(() => import('@/pages/stock/CardDetail'))
const Sales = lazy(() => import('@/pages/sales/Sales'))
const SaleNew = lazy(() => import('@/pages/sales/SaleNew'))
const SaleDetail = lazy(() => import('@/pages/sales/SaleDetail'))
const Acquisitions = lazy(() => import('@/pages/acquisitions/Acquisitions'))
const PurchaseNew = lazy(() => import('@/pages/acquisitions/PurchaseNew'))
const TradeNew = lazy(() => import('@/pages/acquisitions/TradeNew'))
const AcquisitionDetail = lazy(() => import('@/pages/acquisitions/AcquisitionDetail'))
const Expenses = lazy(() => import('@/pages/Expenses'))
const Reports = lazy(() => import('@/pages/Reports'))
const HistoryPage = lazy(() => import('@/pages/History'))
const SettingsPage = lazy(() => import('@/pages/Settings'))

/** Private system: only signed-in team members get past this point (the database enforces it too). */
function RequireTeam({ children }: { children: ReactNode }) {
  const { session, loading, isAdmin, profile } = useAuth()
  const loc = useLocation()
  if (loading || (session && !profile)) return <div className="pt-32"><Spinner /></div>
  if (!session) return <Navigate to={`/entrar${loc.pathname !== '/painel' ? `?voltar=${encodeURIComponent(loc.pathname + loc.search)}` : ''}`} replace />
  if (!isAdmin) return <NoAccess />
  return <>{children}</>
}

export default function App() {
  return (
    <ThemeProvider>
      <MotionConfig reducedMotion="user">
        <BackendProvider fallback={(leaving) => <Splash leaving={leaving} />}>
          <AuthProvider>
            <ToastProvider>
              <BrowserRouter basename={ROUTER_BASE}>
                <Suspense fallback={<div className="pt-32"><Spinner /></div>}>
                  <Routes>
                    <Route path="entrar" element={<Login />} />
                    <Route path="recuperar-senha" element={<Forgot />} />
                    <Route path="nova-senha" element={<ResetPassword />} />
                    <Route path="privacidade" element={<Privacy />} />
                    {/* public marketplace (no login, public RPCs only) */}
                    <Route element={<StoreLayout />}>
                      <Route index element={<StoreHome />} />
                      <Route path="catalogo" element={<Catalog kind="card" />} />
                      <Route path="selados" element={<Catalog kind="sealed" />} />
                      <Route path="produto/:id" element={<Product />} />
                      <Route path="carrinho" element={<CartPage />} />
                      <Route path="sorteios" element={<Raffles />} />
                      <Route path="*" element={<StoreNotFound />} />
                    </Route>
                    {/* private admin area */}
                    <Route element={<RequireTeam><AppLayout /></RequireTeam>}>
                      <Route path="painel" element={<Dashboard />} />
                      <Route path="entrada-rapida" element={<QuickEntry />} />
                      <Route path="anuncios" element={<Listings />} />
                      <Route path="estoque/selado/novo" element={<SealedNew />} />
                      <Route path="estoque" element={<Stock />} />
                      <Route path="estoque/nova" element={<CardNew />} />
                      <Route path="estoque/:id" element={<CardDetail />} />
                      <Route path="vendas" element={<Sales />} />
                      <Route path="vendas/nova" element={<SaleNew />} />
                      <Route path="vendas/:id" element={<SaleDetail />} />
                      <Route path="aquisicoes" element={<Acquisitions />} />
                      <Route path="aquisicoes/compra" element={<PurchaseNew />} />
                      <Route path="aquisicoes/troca" element={<TradeNew />} />
                      <Route path="aquisicoes/:id" element={<AcquisitionDetail />} />
                      <Route path="despesas" element={<Expenses />} />
                      <Route path="relatorios" element={<Reports />} />
                      <Route path="historico" element={<HistoryPage />} />
                      <Route path="configuracoes" element={<SettingsPage />} />
                    </Route>
                  </Routes>
                </Suspense>
              </BrowserRouter>
            </ToastProvider>
          </AuthProvider>
        </BackendProvider>
      </MotionConfig>
    </ThemeProvider>
  )
}
