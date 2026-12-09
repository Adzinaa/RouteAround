import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import esriConfig from '@arcgis/core/config';
import ArcGISMap from '@arcgis/core/Map';
import MapView from '@arcgis/core/views/MapView';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer';
import Graphic from '@arcgis/core/Graphic';
import Point from '@arcgis/core/geometry/Point';
import HeatmapRenderer from '@arcgis/core/renderers/HeatmapRenderer';
import { environment } from '../../../environments/environment';
import {
  ClosureStatsSummary,
  ClosuresStatsService,
  HeatmapPoint,
} from '../../services/closures-stats.service';

@Component({
  selector: 'app-dashboard',
  imports: [DatePipe],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class Dashboard implements OnInit, OnDestroy {
  @ViewChild('heatmapMapNode', { static: true })
  private heatmapMapEl!: ElementRef<HTMLDivElement>;

  private statsService = inject(ClosuresStatsService);
  private view?: MapView;
  private heatmapLayer?: FeatureLayer;

  stats = signal<ClosureStatsSummary | null>(null);
  loading = signal(true);
  error = signal<string | null>(null);
  heatmapScope = signal<'active' | 'all'>('active');

  ngOnInit(): void {
    this.initHeatmapView();
    this.loadStats();
  }

  private initHeatmapView(): void {
    esriConfig.apiKey = environment.arcgis.apiKey;

    const heatmapRenderer = new HeatmapRenderer({
      field: 'weight',
      colorStops: [
        { ratio: 0, color: 'rgba(255, 255, 255, 0)' },
        { ratio: 0.2, color: 'rgba(56, 189, 248, 0.55)' },
        { ratio: 0.5, color: 'rgba(250, 204, 21, 0.78)' },
        { ratio: 0.8, color: 'rgba(249, 115, 22, 0.9)' },
        { ratio: 1, color: 'rgba(220, 38, 38, 0.96)' },
      ],
      radius: 22,
      maxDensity: 0.045,
      minDensity: 0,
    });

    this.heatmapLayer = new FeatureLayer({
      title: 'Heatmap restricții București',
      source: [],
      objectIdField: 'ObjectID',
      geometryType: 'point',
      spatialReference: { wkid: 4326 },
      fields: [
        { name: 'ObjectID', type: 'oid' },
        { name: 'weight', type: 'double' },
        { name: 'reason', type: 'string' },
        { name: 'validity', type: 'string' },
      ],
      renderer: heatmapRenderer,
      opacity: 0.9,
    });

    const map = new ArcGISMap({
      basemap: 'arcgis/navigation',
      layers: [this.heatmapLayer],
    });

    this.view = new MapView({
      container: this.heatmapMapEl.nativeElement,
      map,
      center: [26.1025, 44.4268],
      zoom: 12,
      constraints: {
        minZoom: 11,
      },
    });
  }

  async loadStats(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);

    try {
      const summary = await this.statsService.getAggregatedStats();
      this.stats.set(summary);
      await this.renderHeatmapPoints(summary.heatmapPoints);
    } catch (err) {
      console.error('Eroare la încărcarea datelor în Dashboard:', err);
      this.error.set('Nu s-au putut încărca datele statistice din stratul Closures.');
    } finally {
      this.loading.set(false);
    }
  }

  async setHeatmapScope(scope: 'active' | 'all'): Promise<void> {
    this.heatmapScope.set(scope);
    const current = this.stats();
    if (current) {
      await this.renderHeatmapPoints(current.heatmapPoints);
    }
  }

  private async renderHeatmapPoints(points: HeatmapPoint[]): Promise<void> {
    if (!this.heatmapLayer) return;

    const filtered =
      this.heatmapScope() === 'active'
        ? points.filter((p) => p.isActive)
        : points;

    const graphics = filtered.map(
      (pt, index) =>
        new Graphic({
          geometry: new Point({
            longitude: pt.longitude,
            latitude: pt.latitude,
          }),
          attributes: {
            ObjectID: index + 1,
            weight: pt.weight,
            reason: pt.reason,
            validity: pt.validity,
          },
        })
    );

    const existing = await this.heatmapLayer.queryFeatures();
    await this.heatmapLayer.applyEdits({
      deleteFeatures: existing.features,
      addFeatures: graphics,
    });

    // Menține harta centrată pe București după popularea stratului
    if (this.view) {
      await this.view.when();
      await this.view.goTo({ center: [26.1025, 44.4268], zoom: 12 }, { animate: false });
    }
  }

  ngOnDestroy(): void {
    this.view?.destroy();
  }
}