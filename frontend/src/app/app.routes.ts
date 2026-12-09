import { Routes } from '@angular/router';
import { Map } from './components/map/map';
import { Login } from './components/login/login';
import { Register } from './components/register/register';
import { Dashboard } from './components/dashboard/dashboard';
import { MyReports } from './components/my-reports/my-reports';
import { ReportClosure } from './components/report-closure/report-closure';
import { Admin } from './components/admin/admin';

export const routes: Routes = [
  { path: '', component: Map },
  { path: 'map', component: Map },
  { path: 'login', component: Login },
  { path: 'register', component: Register },
  { path: 'dashboard', component: Dashboard },
  { path: 'my-reports', component: MyReports },
  { path: 'report-closure', component: ReportClosure },
  { path: 'admin', component: Admin },
  { path: '**', redirectTo: '' },
];
