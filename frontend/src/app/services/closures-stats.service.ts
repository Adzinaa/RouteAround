import { Injectable } from '@angular/core';
import esriConfig from '@arcgis/core/config';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer';
import StatisticDefinition from '@arcgis/core/rest/support/StatisticDefinition';
import Polyline from '@arcgis/core/geometry/Polyline';
import { environment } from '../../environments/environment';

export type ClosureValidity = 'active' | 'upcoming' | 'expired';

export interface ReasonStat {
  reason: string;
  label: string;
  color: string;
  count: number;
  activeCount: number;
  percentage: number;
}

export interface StreetStat {
  street: string;
  count: number;
}

export interface TimelineStat {
  date: string;
  count: number;
}

export interface HeatmapPoint {
  longitude: number;
  latitude: number;
  weight: number;
  reason: string;
  validity: ClosureValidity;
  isActive: boolean;
}

export interface ClosureStatsSummary {
  total: number;
  active: number;
  upcoming: number;
  expired: number;
  byReason: ReasonStat[];
  topStreets: StreetStat[];
  byDate: TimelineStat[];
  heatmapPoints: HeatmapPoint[];
  updatedAt: Date;
}

const REASON_CATALOG: Array<{ value: string; label: string; color: string; severity: number }> = [
  { value: 'roadworks', label: 'Lucrări rutiere', color: '#f97316', severity: 1.0 },
  { value: 'accident', label: 'Accident rutier', color: '#ef4444', severity: 1.25 },
  { value: 'event', label: 'Eveniment / Pietonal', color: '#8b5cf6', severity: 0.85 },
  { value: 'flood', label: 'Inundație / Carosabil blocat', color: '#0ea5e9', severity: 1.2 },
];

const REASON_SEVERITY: Record<string, number> = Object.fromEntries(
  REASON_CATALOG.map((r) => [r.value, r.severity])
);

@Injectable({
  providedIn: 'root',
})
export class ClosuresStatsService {
  private layer?: FeatureLayer;

  private getLayer(): FeatureLayer {
    if (!esriConfig.apiKey) {
      esriConfig.apiKey = environment.arcgis.apiKey;
    }
    if (!this.layer) {
      this.layer = new FeatureLayer({
        url: environment.arcgis.closuresLayerUrl,
      });
    }
    return this.layer;
  }

  /**
   * Interogare agregată server-side în ArcGIS (GROUP BY reason)
   */
  async queryServerReasonCounts(): Promise<Record<string, number>> {
    const layer = this.getLayer();
    const query = layer.createQuery();
    query.where = '1 = 1';
    query.groupByFieldsForStatistics = ['reason'];
    query.outStatistics = [
      new StatisticDefinition({
        onStatisticField: 'OBJECTID',
        outStatisticFieldName: 'total_by_reason',
        statisticType: 'count',
      }),
    ];

    const result = await layer.queryFeatures(query);
    const counts: Record<string, number> = {};

    for (const feature of result.features) {
      const reason = String(feature.attributes?.['reason'] ?? 'other').toLowerCase();
      counts[reason] = Number(feature.attributes?.['total_by_reason'] ?? 0);
    }

    return counts;
  }

  /**
   * Returnează doar punctele prelucrate spațial pentru stratul Heatmap (T8)
   */
  async getHeatmapPoints(): Promise<HeatmapPoint[]> {
    const summary = await this.getAggregatedStats();
    return summary.heatmapPoints;
  }

  /**
   * Interogare completă, agregare statistică (T6/T7) și prelucrare spațială (T8)
   */
  async getAggregatedStats(): Promise<ClosureStatsSummary> {
    const layer = this.getLayer();

    const [serverReasonCounts, featureSet] = await Promise.all([
      this.queryServerReasonCounts().catch(() => ({} as Record<string, number>)),
      layer.queryFeatures({
        where: '1 = 1',
        outFields: ['*'],
        returnGeometry: true,
        outSpatialReference: { wkid: 4326 },
      }),
    ]);

    const now = Date.now();
    let active = 0;
    let upcoming = 0;
    let expired = 0;

    const reasonTotals = new Map<string, number>(Object.entries(serverReasonCounts));
    const reasonActiveTotals = new Map<string, number>();
    const streetTotals = new Map<string, number>();
    const dateTotals = new Map<string, number>();
    const heatmapPoints: HeatmapPoint[] = [];

    for (const feature of featureSet.features) {
      const attrs = feature.attributes ?? {};
      const reason = String(attrs['reason'] ?? 'other').toLowerCase();

      if (Object.keys(serverReasonCounts).length === 0) {
        reasonTotals.set(reason, (reasonTotals.get(reason) ?? 0) + 1);
      }

      const validity = this.classifyValidity(attrs, now);
      if (validity === 'active') {
        active++;
        reasonActiveTotals.set(reason, (reasonActiveTotals.get(reason) ?? 0) + 1);
      } else if (validity === 'upcoming') {
        upcoming++;
      } else {
        expired++;
      }

      const streetName = String(
        attrs['street_name'] || attrs['street'] || attrs['name'] || ''
      ).trim();
      if (streetName) {
        streetTotals.set(streetName, (streetTotals.get(streetName) ?? 0) + 1);
      }

      const startMs = this.parseTimestamp(attrs['start_date'] ?? attrs['startDate']);
      if (startMs !== null) {
        const dayKey = new Date(startMs).toISOString().slice(0, 10);
        dateTotals.set(dayKey, (dateTotals.get(dayKey) ?? 0) + 1);
      }

      // Prelucrare spațială: eșantionare puncte de-a lungul segmentului și ponderare
      const sampleCoords = this.extractSpatialSamplePoints(feature.geometry as Polyline | null);
      const weight = this.computeSpatialWeight(validity, reason);

      for (const [longitude, latitude] of sampleCoords) {
        heatmapPoints.push({
          longitude,
          latitude,
          weight,
          reason,
          validity,
          isActive: validity === 'active',
        });
      }
    }

    const total = featureSet.features.length;

    const byReason: ReasonStat[] = REASON_CATALOG.map((item) => {
      const count = reasonTotals.get(item.value) ?? 0;
      return {
        reason: item.value,
        label: item.label,
        color: item.color,
        count,
        activeCount: reasonActiveTotals.get(item.value) ?? 0,
        percentage: total > 0 ? Math.round((count / total) * 100) : 0,
      };
    });

    const topStreets: StreetStat[] = Array.from(streetTotals.entries())
      .map(([street, count]) => ({ street, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const byDate: TimelineStat[] = Array.from(dateTotals.entries())
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date));

    return {
      total,
      active,
      upcoming,
      expired,
      byReason,
      topStreets,
      byDate,
      heatmapPoints,
      updatedAt: new Date(),
    };
  }

  private classifyValidity(attrs: Record<string, any>, nowMs: number): ClosureValidity {
    const status = String(attrs['status'] ?? '').toLowerCase();
    const startMs = this.parseTimestamp(attrs['start_date'] ?? attrs['startDate']);
    const endMs = this.parseTimestamp(attrs['end_date'] ?? attrs['endDate']);

    if (status === 'expired' || (endMs !== null && endMs < nowMs)) {
      return 'expired';
    }
    if (startMs !== null && startMs > nowMs) {
      return 'upcoming';
    }
    return 'active';
  }

  private computeSpatialWeight(validity: ClosureValidity, reason: string): number {
    const validityFactor = validity === 'active' ? 1.0 : validity === 'upcoming' ? 0.6 : 0.3;
    const severityFactor = REASON_SEVERITY[reason] ?? 1.0;
    return Number((validityFactor * severityFactor).toFixed(2));
  }

  /**
   * Eșantionează puncte distribuite uniform pe polilinie (capete + puncte intermediare la ~120m)
   * astfel încât arterele lungi închise să genereze o zonă continuă de intensitate pe heatmap.
   */
  private extractSpatialSamplePoints(geometry: Polyline | null): Array<[number, number]> {
    const paths = geometry?.paths;
    if (!paths || paths.length === 0) return [];

    const samples: Array<[number, number]> = [];
    const minStepDeg = 0.0012; // ~120 m în București

    for (const path of paths) {
      if (path.length === 0) continue;

      let lastKept = path[0];
      samples.push([lastKept[0], lastKept[1]]);

      for (let i = 1; i < path.length; i++) {
        const current = path[i];
        const dist = Math.hypot(current[0] - lastKept[0], current[1] - lastKept[1]);
        const isLastVertex = i === path.length - 1;

        if (dist >= minStepDeg || isLastVertex) {
          samples.push([current[0], current[1]]);
          lastKept = current;
        }
      }
    }

    return samples;
  }

  private parseTimestamp(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const parsed = Date.parse(String(value));
    return Number.isNaN(parsed) ? null : parsed;
  }
}
