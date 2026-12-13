import { Injectable, inject } from '@angular/core';

import {
  addDoc,
  collection,
  serverTimestamp,
  updateDoc
} from 'firebase/firestore';

import { auth, db } from './firebase';
import { Report } from '../models/report';
import { Arcgis } from './arcgis';

@Injectable({
  providedIn: 'root'
})
export class Reports {

  private readonly arcgis = inject(Arcgis);

  async createReport(report: Report): Promise<string> {

    const user = auth.currentUser;

    if (!user || user.uid !== report.user_id) {
      throw new Error('Utilizator neautorizat.');
    }

    const points = report.paths[0].map(
      ([longitude, latitude]) => ({
        longitude,
        latitude
      })
    );

    //Salvare Firestore

    const document = await addDoc(
      collection(db, 'reports'),
      {
        user_id: user.uid,
        reason: report.reason,
        description: report.description,
        start_date: report.start_date,
        end_date: report.end_date,
        points: points,
        created_at: serverTimestamp(),
        sync_status: 'pending',
        arcgis_object_id: null
      }
    );

    //Salvare ArcGIS

    try {

      const objectId = await this.arcgis.addClosure(report);

      console.log('ArcGIS ObjectID:', objectId);
      console.log('ObjectID type:', typeof objectId);

      const numericObjectId = Number(objectId);

      if (!Number.isSafeInteger(numericObjectId) ||
          numericObjectId <= 0) {
        throw new Error('ObjectID invalid.');
      }

      await updateDoc(document, {
        arcgis_object_id: numericObjectId,
        sync_status: 'synced'
      });

      console.log('Firestore update successful');

    } catch (error) {
      console.error('Eroare sincronizare:', error);
    }

    return document.id;
  }
}