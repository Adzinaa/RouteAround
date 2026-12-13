import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';

import { Auth } from '../../services/auth';

@Component({
  selector: 'app-navbar',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './navbar.html',
  styleUrl: './navbar.css',
})
export class Navbar {

  readonly auth = inject(Auth);
  private readonly router = inject(Router);

  async logout(): Promise<void> {

    const confirmed = window.confirm(
      'Ești sigur că vrei să te deconectezi?'
    );

    if (!confirmed) {
      return;
    }

    await this.auth.logout();
    await this.router.navigate(['/login']);
  }
}