import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { Auth } from '../../services/auth';

@Component({
  selector: 'app-register',
  imports: [FormsModule, RouterLink],
  templateUrl: './register.html',
  styleUrl: './register.css',
})
export class Register {

  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

  name = '';
  email = '';
  password = '';
  confirmPassword = '';

  errorMessage = '';
  loading = false;

  async register(): Promise<void> {

    this.errorMessage = '';

    if (this.password !== this.confirmPassword) {
      this.errorMessage = 'Parolele nu coincid.';
      return;
    }

    this.loading = true;

    try {
      await this.auth.register(
        this.name,
        this.email,
        this.password
      );

      await this.router.navigate(['/map']);

    } catch (error) {
      this.errorMessage = 'Înregistrarea a eșuat.';
      console.error(error);
    } finally {
      this.loading = false;
    }
  }
}
