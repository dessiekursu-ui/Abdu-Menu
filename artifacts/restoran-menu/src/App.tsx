import { lazy, Suspense, useEffect } from "react";
import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import MenuPage from "@/pages/menu";
import { ChefHat, Settings, QrCode } from "lucide-react";

/* Admin ve garson sayfalarını lazy load et —
   müşteri menüsü açılırken bu 1600+ satırı indirmesin */
const WaiterPage = lazy(() => import("@/pages/waiter"));
const AdminPage  = lazy(() => import("@/pages/admin"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      retry: 1,
    },
  },
});

/* Sayfa yüklenirken sade arka plan — flicker yok */
function PageLoading() {
  return <div className="min-h-[100dvh] bg-[#F8F5F2]" />;
}

function StaffLanding() {
  const [, navigate] = useLocation();
  return (
    <div className="min-h-[100dvh] bg-[#F8F5F2] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-6 text-center">
        <img src="/logo.png" alt="Sofra" className="h-24 mx-auto drop-shadow-md" />
        <div>
          <h1 className="text-3xl font-serif font-bold text-[#C1440E] tracking-tight">AL-RISALA</h1>
          <p className="text-sm text-stone-500 mt-1">الرسالة — Personel Erişim Paneli</p>
        </div>
        <div className="space-y-3 pt-4">
          <button
            data-testid="btn-waiter"
            onClick={() => navigate("/garson")}
            className="w-full flex items-center gap-4 bg-zinc-900 text-white px-6 py-4 rounded-2xl shadow-lg hover:bg-zinc-800 active:scale-[0.98] transition-all"
          >
            <div className="w-10 h-10 bg-white/10 rounded-xl flex items-center justify-center flex-shrink-0">
              <ChefHat className="w-5 h-5" />
            </div>
            <div className="text-left">
              <p className="font-bold text-base">Garson Paneli</p>
              <p className="text-zinc-400 text-xs">Siparişleri ve çağrıları takip et</p>
            </div>
          </button>
          <button
            data-testid="btn-admin"
            onClick={() => navigate("/admin")}
            className="w-full flex items-center gap-4 bg-white border border-stone-200 text-stone-900 px-6 py-4 rounded-2xl shadow-sm hover:bg-stone-50 active:scale-[0.98] transition-all"
          >
            <div className="w-10 h-10 bg-stone-100 rounded-xl flex items-center justify-center flex-shrink-0">
              <Settings className="w-5 h-5 text-stone-600" />
            </div>
            <div className="text-left">
              <p className="font-bold text-base">Yönetici Paneli</p>
              <p className="text-stone-400 text-xs">Menü, masa ve QR yönetimi</p>
            </div>
          </button>
        </div>
        <div className="flex items-center gap-2 justify-center pt-2 text-stone-400">
          <QrCode className="w-4 h-4" />
          <p className="text-xs">Müşteri erişimi yalnızca masa QR kodu ile</p>
        </div>
      </div>
    </div>
  );
}

function Router() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Switch>
        <Route path="/" component={StaffLanding} />
        <Route path="/masa/:tableId" component={MenuPage} />
        <Route path="/garson" component={WaiterPage} />
        <Route path="/admin" component={AdminPage} />
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

function App() {
  useEffect(() => {
    const shell = document.getElementById("app-shell");
    if (shell) shell.remove();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
