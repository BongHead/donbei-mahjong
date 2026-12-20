import type { Routes } from '@angular/router';
import { authGuard, guestGuard } from '@app/core/guards/auth.guards';

export const routes: Routes = [
    {
        path: 'login',
        canActivate: [guestGuard],
        data: { mode: 'login' },
        loadComponent: async () => (await import('@app/features/auth/auth.page')).AuthPage,
    },
    {
        path: 'register',
        canActivate: [guestGuard],
        data: { mode: 'register' },
        loadComponent: async () => (await import('@app/features/auth/auth.page')).AuthPage,
    },
    {
        path: '',
        canActivate: [authGuard],
        children: [
            { path: '', loadComponent: async () => (await import('@app/features/home/home.page')).HomePage },
            { path: 'lobby', loadComponent: async () => (await import('@app/features/lobby/lobby-room.page')).LobbyRoomPage },
            { path: 'game/:id', loadComponent: async () => (await import('@app/features/game/game-table.page')).GameTablePage },
            { path: 'profile', loadComponent: async () => (await import('@app/features/profile/profile.page')).ProfilePage },
            { path: 'profile/:id', loadComponent: async () => (await import('@app/features/profile/profile.page')).ProfilePage },
        ],
    },
    { path: '**', redirectTo: '' },
];
