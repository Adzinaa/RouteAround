import { Injectable, signal } from '@angular/core';

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  deleteUser
} from 'firebase/auth';

import { doc, getDoc, setDoc } from 'firebase/firestore';

import { auth, db } from './firebase';
import { User } from '../models/user';

@Injectable({
  providedIn: 'root'
})
export class Auth {

  private readonly user = signal<User | null>(null);

  readonly currentUser = this.user.asReadonly();

  readonly initialized: Promise<void>;

  constructor() {
    this.initialized = new Promise<void>((resolve) => {
      onAuthStateChanged(auth, async (firebaseUser) => {
        try {
          if (firebaseUser) {
            const profile = await this.getUserProfile(
              firebaseUser.uid
            );

            this.user.set(profile);
          } else {
            this.user.set(null);
          }
        } catch {
          this.user.set(null);
        } finally {
          resolve();
        }
      });
    });
  }

  async register(
    name: string,
    email: string,
    password: string
  ): Promise<void> {

    if (!name.trim()) {
      throw new Error('Numele este obligatoriu.');
    }

    const credential = await createUserWithEmailAndPassword(
      auth,
      email,
      password
    );

    const user: User = {
      uid: credential.user.uid,
      name: name.trim(),
      email: credential.user.email!,
      role: 'user'
    };

    try {
      await setDoc(doc(db, 'users', user.uid), user);
      this.user.set(user);
    } catch (error) {
      await deleteUser(credential.user);
      throw error;
    }
  }

  async login(
    email: string,
    password: string
  ): Promise<void> {

    const credential = await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

    const user = await this.getUserProfile(
      credential.user.uid
    );

    if (!user) {
      await this.logout();
      throw new Error('Profilul utilizatorului nu există.');
    }

    this.user.set(user);
  }

  async logout(): Promise<void> {
    await signOut(auth);
    this.user.set(null);
  }

  async getUserProfile(uid: string): Promise<User | null> {

    const snapshot = await getDoc(doc(db, 'users', uid));

    if (!snapshot.exists()) {
      return null;
    }

    return snapshot.data() as User;
  }

  isAuthenticated(): boolean {
    return this.currentUser() !== null;
  }

  isAdmin(): boolean {
    return this.currentUser()?.role === 'admin';
  }
}