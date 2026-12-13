import { ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import esriConfig from '@arcgis/core/config';
import ArcGISMap from '@arcgis/core/Map';
import MapView from '@arcgis/core/views/MapView';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer';
import PopupTemplate from '@arcgis/core/PopupTemplate';
import Graphic from '@arcgis/core/Graphic';
import UniqueValueRenderer from '@arcgis/core/renderers/UniqueValueRenderer';
import SizeVariable from '@arcgis/core/renderers/visualVariables/SizeVariable';
import SimpleLineSymbol from '@arcgis/core/symbols/SimpleLineSymbol';
import { environment } from '../../../environments/environment';
import Search from '@arcgis/core/widgets/Search';
import LocatorSearchSource from '@arcgis/core/widgets/Search/LocatorSearchSource';
import Extent from '@arcgis/core/geometry/Extent';
import Locate from '@arcgis/core/widgets/Locate';
import GraphicsLayer from '@arcgis/core/layers/GraphicsLayer';
import Point from '@arcgis/core/geometry/Point';
import SimpleMarkerSymbol from '@arcgis/core/symbols/SimpleMarkerSymbol';
import { RoutingService } from '../../services/routing';
import { executeQueryJSON } from '@arcgis/core/rest/query';
import Query from '@arcgis/core/rest/support/Query';

type ValidityMode = 'active' | 'upcoming' | 'expired' | 'all';

interface ReasonOption {
  value: string;
  label: string;
  color: string;
}

const REASON_OPTIONS: ReasonOption[] = [
  { value: 'roadworks', label: 'Lucrări rutiere', color: '#f97316' },
  { value: 'accident', label: 'Accident rutier', color: '#ef4444' },
  { value: 'event', label: 'Eveniment / Pietonal', color: '#8b5cf6' },
  { value: 'flood', label: 'Inundație / Carosabil blocat', color: '#0ea5e9' },
];

const REASON_META: Record<string, { label: string; color: string }> = Object.fromEntries(
  REASON_OPTIONS.map((r) => [r.value, { label: r.label, color: r.color }])
);

@Component({
  selector: 'app-map',
  imports: [],
  templateUrl: './map.html',
  styleUrl: './map.css',
})
export class Map implements OnInit, OnDestroy {
  @ViewChild('mapViewNode', { static: true }) private mapViewEl!: ElementRef<HTMLDivElement>;
  private cdr = inject(ChangeDetectorRef);

  private view?: MapView;
  private closuresLayer?: FeatureLayer;
  private highlightHandle?: { remove: () => void };
  private pointerMoveHandle?: { remove: () => void };

  private startFieldInfo: { name: string; isDate: boolean } | null = null;
  private endFieldInfo: { name: string; isDate: boolean } | null = null;
  private statusFieldName: string | null = null;

  readonly reasonOptions = REASON_OPTIONS;
  readonly validityOptions: Array<{ value: ValidityMode; label: string }> = [
    { value: 'active', label: 'Active acum' },
    { value: 'upcoming', label: 'Programate' },
    { value: 'expired', label: 'Expirate' },
    { value: 'all', label: 'Toate' },
  ];

  selectedReasons = new Set<string>(REASON_OPTIONS.map((r) => r.value));
  validityFilter: ValidityMode = 'active';
  visibleCount = 0;
  isPanelCollapsed = false;

  // rutare (t19)
  private routingService = inject(RoutingService);
  private routeLayer = new GraphicsLayer();
  private plecare?: Point;
  routeMode = false;
  routeMessage = '';
  hasRoute = false;

  get hasActiveFilters(): boolean {
    return (
      this.validityFilter !== 'active' ||
      this.selectedReasons.size !== this.reasonOptions.length
    );
  }

  ngOnInit(): void {
    esriConfig.apiKey = environment.arcgis.apiKey;

    const dynamicWidth = new SizeVariable({
      valueExpression: '$view.scale',
      stops: [
        { value: 5000, size: 7 },
        { value: 25000, size: 4.5 },
        { value: 105000, size: 2 },
        { value: 160000, size: 1.5 },
      ],
    });

    const closuresRenderer = new UniqueValueRenderer({
      field: 'reason',
      defaultSymbol: new SimpleLineSymbol({ color: '#6b7280', width: 2 }),
      uniqueValueInfos: REASON_OPTIONS.map((item) => ({
        value: item.value,
        label: item.label,
        symbol: new SimpleLineSymbol({ color: item.color, width: 2 }),
      })),
      visualVariables: [dynamicWidth],
    });

    const closuresPopup = new PopupTemplate({
      title: (target: any) => {
        const attrs = target?.graphic?.attributes ?? {};
        return attrs.street_name || attrs.street || attrs.name || 'Segment de drum închis';
      },
      content: (target: any) => this.buildPopupContent(target?.graphic?.attributes ?? {}),
    });

    this.closuresLayer = new FeatureLayer({
      url: environment.arcgis.closuresLayerUrl,
      outFields: ['*'],
      renderer: closuresRenderer,
      popupTemplate: closuresPopup,
      popupEnabled: true,
      minScale: 160000,
    });

    const map = new ArcGISMap({
      basemap: 'arcgis/navigation',
      layers: [this.closuresLayer, this.routeLayer],
    });

    this.view = new MapView({
      container: this.mapViewEl.nativeElement,
      map,
      center: [26.1025, 44.4268],
      zoom: 12,
      constraints: {
        minZoom: 10,
      },
    });

    this.setupHoverHighlight(this.closuresLayer);
    this.initLayerFiltering();
    this.addSearch();
    this.addLocate();
    this.setupRouting();
  }

  private async initLayerFiltering(): Promise<void> {
    if (!this.closuresLayer) return;

    await this.closuresLayer.load();
    const fields = this.closuresLayer.fields ?? [];

    const startField = fields.find((f) => f.name === 'start_date' || f.name === 'startDate');
    if (startField) {
      this.startFieldInfo = { name: startField.name, isDate: startField.type === 'date' };
    }

    const endField = fields.find((f) => f.name === 'end_date' || f.name === 'endDate');
    if (endField) {
      this.endFieldInfo = { name: endField.name, isDate: endField.type === 'date' };
    }

    const statusField = fields.find((f) => f.name === 'status');
    if (statusField) {
      this.statusFieldName = statusField.name;
    }

    await this.applyFilters();
  }

  toggleReason(reason: string): void {
    if (this.selectedReasons.has(reason)) {
      this.selectedReasons.delete(reason);
    } else {
      this.selectedReasons.add(reason);
    }
    this.applyFilters();
  }

  selectAllReasons(): void {
    this.selectedReasons = new Set(this.reasonOptions.map((r) => r.value));
    this.applyFilters();
  }

  setValidityFilter(mode: ValidityMode): void {
    this.validityFilter = mode;
    this.applyFilters();
  }

  resetFilters(): void {
    this.selectedReasons = new Set(this.reasonOptions.map((r) => r.value));
    this.validityFilter = 'active';
    this.applyFilters();
  }

  private async applyFilters(): Promise<void> {
    if (!this.closuresLayer) return;

    const clauses: string[] = [];

    if (this.selectedReasons.size === 0) {
      clauses.push('1 = 0');
    } else if (this.selectedReasons.size < this.reasonOptions.length) {
      const values = Array.from(this.selectedReasons)
        .map((r) => `'${r.replace(/'/g, "''")}'`)
        .join(', ');
      clauses.push(`reason IN (${values})`);
    }

    const validityClause = this.buildValidityClause();
    if (validityClause) {
      clauses.push(validityClause);
    }

    this.closuresLayer.definitionExpression = clauses.length > 0 ? clauses.join(' AND ') : '1 = 1';

    try {
      this.visibleCount = await this.closuresLayer.queryFeatureCount();
    } catch {
      this.visibleCount = 0;
    }
    this.cdr.detectChanges();
  }

  private buildValidityClause(mode: ValidityMode = this.validityFilter): string | null {
    if (mode === 'all') return null;

    const nowLiteral = (isDate: boolean) =>
      isDate ? 'CURRENT_TIMESTAMP' : `'${new Date().toISOString()}'`;

    if (mode === 'active') {
      const parts: string[] = [];
      if (this.statusFieldName) {
        parts.push(`(${this.statusFieldName} IS NULL OR LOWER(${this.statusFieldName}) <> 'expired')`);
      }
      if (this.startFieldInfo) {
        parts.push(
          `(${this.startFieldInfo.name} IS NULL OR ${this.startFieldInfo.name} <= ${nowLiteral(this.startFieldInfo.isDate)})`
        );
      }
      if (this.endFieldInfo) {
        parts.push(
          `(${this.endFieldInfo.name} IS NULL OR ${this.endFieldInfo.name} >= ${nowLiteral(this.endFieldInfo.isDate)})`
        );
      }
      return parts.length > 0 ? parts.join(' AND ') : null;
    }

    if (mode === 'upcoming') {
      if (!this.startFieldInfo) return '1 = 0';
      return `${this.startFieldInfo.name} > ${nowLiteral(this.startFieldInfo.isDate)}`;
    }

    if (mode === 'expired') {
      const expiredParts: string[] = [];
      if (this.statusFieldName) {
        expiredParts.push(`LOWER(${this.statusFieldName}) = 'expired'`);
      }
      if (this.endFieldInfo) {
        expiredParts.push(
          `${this.endFieldInfo.name} < ${nowLiteral(this.endFieldInfo.isDate)}`
        );
      }
      return expiredParts.length > 0 ? `(${expiredParts.join(' OR ')})` : '1 = 0';
    }

    return null;
  }

  private async setupHoverHighlight(closuresLayer: FeatureLayer): Promise<void> {
    if (!this.view) return;

    const closuresLayerView = await this.view.whenLayerView(closuresLayer);
    let hoveredObjectId: number | null = null;
    let hitTestSequence = 0;

    this.pointerMoveHandle = this.view.on('pointer-move', async (event) => {
      if (!this.view) return;

      const currentSeq = ++hitTestSequence;
      const response = await this.view.hitTest(event, { include: closuresLayer });
      if (currentSeq !== hitTestSequence) return;

      const hit = response.results.find((r) => r.type === 'graphic') as
        | { graphic: Graphic }
        | undefined;

      if (hit?.graphic) {
        this.mapViewEl.nativeElement.style.cursor = 'pointer';
        const objectId = hit.graphic.attributes?.['OBJECTID'] ?? null;

        if (objectId !== hoveredObjectId) {
          this.highlightHandle?.remove();
          this.highlightHandle = closuresLayerView.highlight(hit.graphic);
          hoveredObjectId = objectId;
        }
      } else if (hoveredObjectId !== null) {
        this.mapViewEl.nativeElement.style.cursor = 'default';
        this.highlightHandle?.remove();
        this.highlightHandle = undefined;
        hoveredObjectId = null;
      }
    });
  }

  private buildPopupContent(attrs: Record<string, any>): HTMLElement {
    const container = document.createElement('div');
    container.style.fontFamily = 'inherit';
    container.style.fontSize = '13px';
    container.style.lineHeight = '1.5';
    container.style.color = '#1e293b';

    const reasonKey = String(attrs['reason'] ?? '').toLowerCase();
    const meta = REASON_META[reasonKey] ?? {
      label: attrs['reason'] || 'Restricție rutieră',
      color: '#6b7280',
    };

    const badge = document.createElement('span');
    badge.textContent = meta.label;
    badge.style.display = 'inline-block';
    badge.style.padding = '2px 8px';
    badge.style.marginBottom = '8px';
    badge.style.borderRadius = '999px';
    badge.style.backgroundColor = meta.color;
    badge.style.color = '#ffffff';
    badge.style.fontWeight = '600';
    badge.style.fontSize = '12px';
    container.appendChild(badge);

    const description = attrs['description'] || attrs['details'];
    if (description) {
      const descEl = document.createElement('p');
      descEl.textContent = String(description);
      descEl.style.margin = '4px 0 8px 0';
      container.appendChild(descEl);
    }

    const rows: Array<[string, string]> = [];
    const startRaw = attrs['start_date'] ?? attrs['startDate'];
    const endRaw = attrs['end_date'] ?? attrs['endDate'];
    const statusRaw = attrs['status'];

    if (startRaw) rows.push(['Început:', this.formatDate(startRaw)]);
    if (endRaw) rows.push(['Sfârșit estimat:', this.formatDate(endRaw)]);
    if (statusRaw !== undefined && statusRaw !== null) {
      rows.push(['Status:', this.formatStatus(statusRaw)]);
    }

    if (rows.length > 0) {
      const list = document.createElement('div');
      list.style.borderTop = '1px solid #e2e8f0';
      list.style.paddingTop = '6px';

      for (const [label, value] of rows) {
        const row = document.createElement('div');
        row.style.marginBottom = '2px';
        const strong = document.createElement('strong');
        strong.textContent = `${label} `;
        row.appendChild(strong);
        row.appendChild(document.createTextNode(value));
        list.appendChild(row);
      }
      container.appendChild(list);
    }

    return container;
  }

  private formatDate(value: unknown): string {
    const date = typeof value === 'number' ? new Date(value) : new Date(String(value));
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleString('ro-RO', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  private formatStatus(value: unknown): string {
    const normalized = String(value).toLowerCase();
    if (normalized === 'active' || normalized === '1' || normalized === 'true') return 'Activă';
    if (normalized === 'expired' || normalized === 'inactive' || normalized === '0' || normalized === 'false') {
      return 'Expirată';
    }
    return String(value);
  }

  // bara de cautare pentru adrese din bucuresti (t17)
  private addSearch(): void {
    if (!this.view) return;

    // zona bucurestiului, ca sa nu caute in alte orase
    const bucuresti = new Extent({
      xmin: 25.95,
      ymin: 44.33,
      xmax: 26.25,
      ymax: 44.55,
      spatialReference: { wkid: 4326 },
    });

    const search = new Search({
      view: this.view,
      includeDefaultSources: false,
      popupEnabled: false,
      sources: [
        new LocatorSearchSource({
          url: 'https://geocode-api.arcgis.com/arcgis/rest/services/World/GeocodeServer',
          name: 'Adrese din București',
          placeholder: 'Caută o adresă din București',
          countryCode: 'ROU',
          filter: { geometry: bucuresti },
          maxSuggestions: 6,
        }),
      ],
    });

    this.view.ui.add(search, { position: 'top-left', index: 0 });
  }

  // butonul care arata locatia curenta pe harta (t18)
  private addLocate(): void {
    if (!this.view) return;

    const locate = new Locate({
      view: this.view,
      scale: 5000,
      popupEnabled: false,
    });

    this.view.ui.add(locate, 'top-left');
  }

  // click pe harta: primul click e plecarea, al doilea destinatia (t19)
  private setupRouting(): void {
    if (!this.view) return;

    this.view.on('click', async (event) => {
      if (!this.routeMode) return;
      // in modul traseu nu deschidem popup-urile
      event.stopPropagation();

      const punct = event.mapPoint;
      if (!punct) return;

      if (!this.plecare) {
        this.plecare = punct;
        this.routeLayer.add(this.punctPeHarta(punct, '#16a34a'));
        this.routeMessage = 'Acum dă click pe destinație.';
        this.cdr.detectChanges();
        return;
      }

      const plecare = this.plecare;
      this.routeLayer.add(this.punctPeHarta(punct, '#dc2626'));
      this.routeMode = false;
      this.routeMessage = 'Se calculează traseul...';
      this.cdr.detectChanges();

      try {
        const bariere = await this.getActiveClosures();
        const rezultat = await this.routingService.calculeazaTraseu(plecare, punct, bariere);
        rezultat.traseu.symbol = new SimpleLineSymbol({ color: '#2563eb', width: 5 });
        this.routeLayer.add(rezultat.traseu);
        this.routeMessage =
          `${rezultat.km.toFixed(1)} km · ${Math.round(rezultat.minute)} min` +
          ` · ocolește ${bariere.length} străzi închise`;
        this.hasRoute = true;
      } catch (eroare) {
        console.error(eroare);
        this.routeMessage = 'Nu s-a putut calcula traseul.';
        this.hasRoute = true;
      }
      this.cdr.detectChanges();
    });
  }

  // strazile inchise active acum, transformate in bariere pentru rutare (t20)
  // foloseste aceeasi conditie ca filtrul "active acum" al hartii
  private async getActiveClosures(): Promise<Graphic[]> {
    if (!this.view) return [];

    const query = new Query({
      where: this.buildValidityClause('active') ?? '1 = 1',
      returnGeometry: true,
      outSpatialReference: this.view.spatialReference,
    });

    const rezultat = await executeQueryJSON(environment.arcgis.closuresLayerUrl, query);
    return rezultat.features;
  }

  // butonul calculeaza traseu
  startRoute(): void {
    this.clearRoute();
    this.routeMode = true;
    this.routeMessage = 'Dă click pe hartă pe punctul de plecare.';
  }

  // sterge punctele si traseul de pe harta
  clearRoute(): void {
    this.routeLayer.removeAll();
    this.plecare = undefined;
    this.routeMode = false;
    this.routeMessage = '';
    this.hasRoute = false;
  }

  private punctPeHarta(punct: Point, culoare: string): Graphic {
    return new Graphic({
      geometry: punct,
      symbol: new SimpleMarkerSymbol({
        color: culoare,
        size: 12,
        outline: { color: '#ffffff', width: 2 },
      }),
    });
  }

  ngOnDestroy(): void {
    this.highlightHandle?.remove();
    this.pointerMoveHandle?.remove();
    this.view?.destroy();
  }
}