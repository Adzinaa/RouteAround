export type UserRole = 'user' | 'admin';

export interface User {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
}