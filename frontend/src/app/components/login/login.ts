import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { Auth } from '../../services/auth';

@Component({
  selector: 'app-login',
  imports: [FormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login {

  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

  email = '';
  password = '';

  errorMessage = '';
  loading = false;

  async login(): Promise<void> {

    this.errorMessage = '';
    this.loading = true;

    try {
      await this.auth.login(this.email, this.password);

      await this.router.navigate(['/map']);

    } catch (error) {
      this.errorMessage = 'Autentificarea a eșuat.';
      console.error(error);
    } finally {
      this.loading = false;
    }
  }
}