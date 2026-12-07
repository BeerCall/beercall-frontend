// src/App.tsx
import React, { Suspense, useEffect, useState } from 'react';
import {BrowserRouter, Routes, Route, Navigate} from 'react-router-dom';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {useUserStore} from './store/useUserStore';
import {usePushNotifications} from './hooks/usePushNotifications';
import Layout from './components/Layout';
import ToastContainer from './components/UI/ToastContainer';
import UpdateBanner from './components/UI/UpdateBanner';
import PersistentDashboard from './components/PersistentDashboard';
import PersistentConnections from './components/PersistentConnections';
// Préchargement GLB au repos : aucun Canvas, aucun contexte WebGL.
import WorldWarmup from './components/WorldWarmup';
import { recoverableImport } from './lib/chunkRecovery';
import { resetFirebaseSession } from './lib/firebaseSession';
import { PerformancePanel } from 'virtual:perf-panel';

// Lazy loading extrême pour tuer le Bundle Size Obèse (LCP optimisé).
// Chaque import est enveloppé : un chunk disparu après rebuild déclenche la
// récupération (rechargement unique puis message visible), jamais un écran blanc.
const Login = React.lazy(recoverableImport(() => import('./pages/Login'), 'Login'));
const SignUp = React.lazy(recoverableImport(() => import('./pages/SignUp.tsx'), 'SignUp'));
let preparedProfile: typeof import('./pages/Profile.tsx')['default'] | undefined;
const loadProfile = recoverableImport(() => import('./pages/Profile.tsx').then(module => {
    preparedProfile = module.default;
    return module;
}), 'Profile');
const Profile = React.lazy(loadProfile);
function ProfileRoute() {
    // Resolving the ES module alone does not resolve React.lazy's first render.
    // Select once per route mount so a late preload cannot remount a live editor.
    const [Page] = useState(() => preparedProfile ?? Profile);
    return <Page/>;
}
const ChatPage = React.lazy(recoverableImport(() => import('./pages/ChatPage'), 'ChatPage'));
const Recap = React.lazy(recoverableImport(() => import('./pages/Recap'), 'Recap'));

const createQueryClient = () => new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 1000 * 60 * 5,
            refetchOnWindowFocus: true,
        },
    },
});

const ProtectedRoute = ({ isAuthenticated, children, requireAuth = true }: { isAuthenticated: boolean, children: React.ReactNode, requireAuth?: boolean }) => {
    if (requireAuth && !isAuthenticated) return <Navigate to="/login" replace />;
    if (!requireAuth && isAuthenticated) return <Navigate to="/dashboard" replace />;
    return <>{children}</>;
};

const LoadingFallback = () => (
    <div className="flex h-full min-h-0 w-full items-center justify-center bg-gray-50">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-beer"></div>
    </div>
);

export default function App() {
    const isAuthenticated = useUserStore((state) => state.isAuthenticated);
    const username = useUserStore((state) => state.username);
    return <>
        <UpdateBanner/>
        <AppSession key={isAuthenticated ? `user:${username}` : 'guest'} isAuthenticated={isAuthenticated}/>
    </>;
}

function AppSession({ isAuthenticated }: { isAuthenticated: boolean }) {
    const [queryClient] = useState(createQueryClient);
    const [diagnostics, setDiagnostics] = useState(() => {
        const requested = new URLSearchParams(window.location.search).get('perf') === '1';
        try { return requested || sessionStorage.getItem('beercall:perf') === '1'; }
        catch { return requested; }
    });
    useEffect(() => () => queryClient.clear(), [queryClient]);
    useEffect(() => {
        if (!isAuthenticated) void resetFirebaseSession();
    }, [isAuthenticated]);
    useEffect(() => () => {
        // Changement de compte/déconnexion : ne jamais laisser la session
        // Firebase d'un compte précédent rejouer une intention sous un autre UID.
        void resetFirebaseSession();
    }, []);
    useEffect(() => {
        if (isAuthenticated) void loadProfile().catch(() => {});
    }, [isAuthenticated]);
    useEffect(() => {
        const enable = () => {
            setDiagnostics(true);
            try { sessionStorage.setItem('beercall:perf', '1'); } catch { /* Storage is optional. */ }
        };
        const disable = () => {
            setDiagnostics(false);
            try { sessionStorage.removeItem('beercall:perf'); } catch { /* Storage is optional. */ }
        };
        window.addEventListener('beercall:diagnostics-enable', enable);
        window.addEventListener('beercall:diagnostics-disable', disable);
        return () => {
            window.removeEventListener('beercall:diagnostics-enable', enable);
            window.removeEventListener('beercall:diagnostics-disable', disable);
        };
    }, []);

    usePushNotifications();

    return (
        <QueryClientProvider client={queryClient}>
            <BrowserRouter unstable_useTransitions={false}>
                <ToastContainer/>
                {diagnostics && PerformancePanel ? <Suspense fallback={null}><PerformancePanel/></Suspense> : null}
                <Suspense fallback={<LoadingFallback />}>
                    <Routes>
                        <Route element={<Layout/>}>
                            {/* Public (Guest Only) Routes */}
                            <Route path="/login" element={<ProtectedRoute isAuthenticated={isAuthenticated} requireAuth={false}><Login/></ProtectedRoute>} />
                            <Route path="/signup" element={<ProtectedRoute isAuthenticated={isAuthenticated} requireAuth={false}><SignUp/></ProtectedRoute>} />

                            {/* Protected Routes */}
                            <Route path="/profile" element={<ProtectedRoute isAuthenticated={isAuthenticated}><ProfileRoute/></ProtectedRoute>} />
                            <Route path="/profile/:id" element={<ProtectedRoute isAuthenticated={isAuthenticated}><ProfileRoute/></ProtectedRoute>} />
                            <Route path="/connections" element={<ProtectedRoute isAuthenticated={isAuthenticated}>{null}</ProtectedRoute>} />
                            <Route path="/dashboard" element={<ProtectedRoute isAuthenticated={isAuthenticated}>{null}</ProtectedRoute>} />
                            <Route path="/recap" element={<ProtectedRoute isAuthenticated={isAuthenticated}><Recap/></ProtectedRoute>} />
                            <Route path="/recap/squad/:squadId" element={<ProtectedRoute isAuthenticated={isAuthenticated}><Recap/></ProtectedRoute>} />
                            <Route path="/recap/:year" element={<ProtectedRoute isAuthenticated={isAuthenticated}><Recap/></ProtectedRoute>} />
                            <Route path="/squad/:id" element={<ProtectedRoute isAuthenticated={isAuthenticated}>{null}</ProtectedRoute>} />
                            <Route path="/squad/:squadId/beer-call/:beerCallId/chat" element={<ProtectedRoute isAuthenticated={isAuthenticated}><ChatPage/></ProtectedRoute>} />
                            <Route path="/squad/:id/chat" element={<ProtectedRoute isAuthenticated={isAuthenticated}><ChatPage/></ProtectedRoute>} />

                            {/* Fallback */}
                            <Route path="*" element={<Navigate to={isAuthenticated ? "/dashboard" : "/login"} replace/>}/>
                        </Route>
                    </Routes>
                </Suspense>
                <PersistentDashboard/>
                <PersistentConnections/>
                <WorldWarmup/>
            </BrowserRouter>
        </QueryClientProvider>
    );
}
