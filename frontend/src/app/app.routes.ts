import { Routes } from '@angular/router';

import { Map } from './components/map/map';
import { Login } from './components/login/login';
import { Register } from './components/register/register';
import { Dashboard } from './components/dashboard/dashboard';
import { MyReports } from './components/my-reports/my-reports';
import { ReportClosure } from './components/report-closure/report-closure';
import { Admin } from './components/admin/admin';

import { authGuard } from './guards/auth-guard';
import { adminGuard } from './guards/admin-guard';

export const routes: Routes = [

  { path: '', component: Map },
  { path: 'map', component: Map },
  { path: 'login', component: Login },
  { path: 'register', component: Register },
  { path: 'dashboard', component: Dashboard },

  {
    path: 'my-reports',
    component: MyReports,
    canActivate: [authGuard]
  },

  {
    path: 'report-closure',
    component: ReportClosure,
    canActivate: [authGuard]
  },

  {
    path: 'admin',
    component: Admin,
    canActivate: [adminGuard]
  },

  { path: '**', redirectTo: '' }
];