import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Navbar } from './components/navbar/navbar';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { auth, db } from './services/firebase';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Navbar],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly title = signal('route-around');

  async testFirebase(email: string, password: string): Promise<void> {
    try {
      const credential = await signInWithEmailAndPassword(
        auth,
        email,
        password
      );

      const userRef = doc(db, 'users', credential.user.uid);
      const userSnapshot = await getDoc(userRef);

      console.log('Authentication successful');

      if (userSnapshot.exists()) {
        console.log('User profile:', userSnapshot.data());
      } else {
        console.log('User profile not found');
      }

      await signOut(auth);

    } catch (error) {
      console.error('Firebase error:', error);
    }
  }
}
