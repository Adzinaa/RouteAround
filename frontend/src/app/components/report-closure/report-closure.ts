import {
  Component,
  AfterViewInit,
  OnDestroy,
  ViewChild,
  ElementRef,
  ChangeDetectorRef,
  inject
} from '@angular/core';

import { FormsModule } from '@angular/forms';

import esriConfig from '@arcgis/core/config';
import ArcGISMap from '@arcgis/core/Map';
import MapView from '@arcgis/core/views/MapView';
import GraphicsLayer from '@arcgis/core/layers/GraphicsLayer';
import Graphic from '@arcgis/core/Graphic';
import Polyline from '@arcgis/core/geometry/Polyline';
import Point from '@arcgis/core/geometry/Point';

import { environment } from '../../../environments/environment';
import { ClosureReason, Report } from '../../models/report';
import { Auth } from '../../services/auth';
import { Reports } from '../../services/reports';

@Component({
  selector: 'app-report-closure',
  imports: [FormsModule],
  templateUrl: './report-closure.html',
  styleUrl: './report-closure.css',
})
export class ReportClosure implements AfterViewInit, OnDestroy {

  private readonly reportsService = inject(Reports);
  loading = false;

  @ViewChild('mapViewNode')
  private mapViewNode!: ElementRef<HTMLDivElement>;

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly auth = inject(Auth);

  private view?: MapView;
  private graphicsLayer = new GraphicsLayer();

  points: number[][] = [];

  reason: ClosureReason = 'roadworks';
  description = '';

  startDate = this.today;
  startTime = this.currentTime;

  endDate = '';
  endTime = '';

  errorMessage = '';
  successMessage = '';

  // Data curenta in fusul orar local

  get today(): string {
    const now = new Date();

    const local = new Date(
      now.getTime() - now.getTimezoneOffset() * 60000
    );

    return local.toISOString().split('T')[0];
  }

  // Ora curenta

  get currentTime(): string {
    const now = new Date();

    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');

    return `${hours}:${minutes}`;
  }

  // Prima data permisa pentru finalizarea restrictiei

  get minEndDate(): string {
    return this.startDate > this.today
      ? this.startDate
      : this.today;
  }

  ngAfterViewInit(): void {

    esriConfig.apiKey = environment.arcgis.apiKey;

    const map = new ArcGISMap({
      basemap: 'arcgis/navigation',
      layers: [this.graphicsLayer]
    });

    this.view = new MapView({
      container: this.mapViewNode.nativeElement,
      map: map,
      center: [26.1025, 44.4268],
      zoom: 13
    });

    this.view.on('click', (event) => {

      const longitude = event.mapPoint.longitude;
      const latitude = event.mapPoint.latitude;

      if (longitude == null || latitude == null) {
        return;
      }

      this.successMessage = '';
      this.errorMessage = '';

      this.points.push([longitude, latitude]);

      this.drawSegment();

      this.cdr.detectChanges();
    });
  }

  private drawSegment(): void {

    this.graphicsLayer.removeAll();

    if (this.points.length >= 2) {

      const polyline = new Polyline({
        paths: [this.points],
        spatialReference: { wkid: 4326 }
      });

      const line = new Graphic({
        geometry: polyline,
        symbol: {
          type: 'simple-line',
          color: '#dc2626',
          width: 5
        }
      });

      this.graphicsLayer.add(line);
    }

    for (const coordinates of this.points) {

      const point = new Graphic({
        geometry: new Point({
          longitude: coordinates[0],
          latitude: coordinates[1]
        }),
        symbol: {
          type: 'simple-marker',
          color: '#dc2626',
          size: 9,
          outline: {
            color: 'white',
            width: 2
          }
        }
      });

      this.graphicsLayer.add(point);
    }
  }

  undoLastPoint(): void {
    this.points.pop();
    this.drawSegment();
  }

  resetSegment(): void {
    this.points = [];
    this.graphicsLayer.removeAll();
  }

  // Actualizeaza ora de inceput cu ora curenta

  useCurrentTime(): void {
    this.startTime = this.currentTime;
  }

  // Elimina data de sfarsit daca devine invalida
  // dupa modificarea datei de inceput

  onStartDateChange(): void {
    if (this.endDate && this.endDate < this.minEndDate) {
      this.endDate = '';
    }
  }

  async submitReport(): Promise<void> {

    if (this.loading) {
      return;
    }

    this.errorMessage = '';
    this.successMessage = '';

    const user = this.auth.currentUser();

    if (!user) {
      this.errorMessage = 'Trebuie să fii autentificat.';
      return;
    }

    if (this.points.length < 2) {
      this.errorMessage =
        'Selectează cel puțin două puncte pe hartă.';
      return;
    }

    if (!this.description.trim()) {
      this.errorMessage = 'Completează descrierea.';
      return;
    }

    if (!this.startDate || !this.endDate) {
      this.errorMessage = 'Completează datele obligatorii.';
      return;
    }

    if (this.endDate < this.today) {
      this.errorMessage =
        'Data de sfârșit nu poate fi anterioară zilei curente.';
      return;
    }

    if (this.endDate < this.startDate) {
      this.errorMessage =
        'Data de sfârșit nu poate fi anterioară datei de început.';
      return;
    }

    const startTime = this.startTime || this.currentTime;
    const endTime = this.endTime || '23:59:59';

    const start = new Date(
      `${this.startDate}T${startTime}`
    ).getTime();

    const end = new Date(
      `${this.endDate}T${endTime}`
    ).getTime();

    if (!Number.isFinite(start) || !Number.isFinite(end)) {
      this.errorMessage = 'Datele introduse sunt invalide.';
      return;
    }

    if (end <= start) {
      this.errorMessage =
        'Finalizarea trebuie să fie după începutul restricției.';
      return;
    }

    if (end <= Date.now()) {
      this.errorMessage =
        'Nu poți raporta o restricție deja expirată.';
      return;
    }

    const report: Report = {
      user_id: user.uid,
      reason: this.reason,
      description: this.description.trim(),
      start_date: start,
      end_date: end,
      paths: [this.points.map(point => [...point])]
    };

    this.loading = true;

    try {

      const reportId = await this.reportsService.createReport(report);

      console.log('Raportare salvată:', reportId);

      this.resetSegment();

      this.reason = 'roadworks';
      this.description = '';

      this.startDate = this.today;
      this.startTime = this.currentTime;

      this.endDate = '';
      this.endTime = '';

      this.successMessage =
        'Raportarea a fost salvată.';
    } catch (error) {

      console.error('Eroare la salvarea raportării:', error);

      this.errorMessage =
        'Raportarea nu a putut fi salvată. Încearcă din nou.';

    } finally {
    this.loading = false;
    this.cdr.detectChanges();
    }
  }

  ngOnDestroy(): void {
    this.view?.destroy();
  }
}