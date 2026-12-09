import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import esriConfig from '@arcgis/core/config';
import ArcGISMap from '@arcgis/core/Map';
import MapView from '@arcgis/core/views/MapView';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer';
import UniqueValueRenderer from '@arcgis/core/renderers/UniqueValueRenderer';
import SizeVariable from '@arcgis/core/renderers/visualVariables/SizeVariable';
import SimpleLineSymbol from '@arcgis/core/symbols/SimpleLineSymbol';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-map',
  imports: [],
  templateUrl: './map.html',
  styleUrl: './map.css',
})
export class Map implements OnInit, OnDestroy {
  @ViewChild('mapViewNode', { static: true }) private mapViewEl!: ElementRef<HTMLDivElement>;
  private view?: MapView;

  ngOnInit(): void {
    // Task 1: Autentificare ArcGIS
    esriConfig.apiKey = environment.arcgis.apiKey;

    // Scalare dinamică a grosimii liniilor în funcție de nivelul de zoom
    const dynamicWidth = new SizeVariable({
      valueExpression: '$view.scale',
      stops: [
        { value: 5000, size: 7 },     // zoom aproape pe stradă
        { value: 25000, size: 4.5 },  // nivel de cartier
        { value: 105000, size: 2 },   // vedere generală București (zoom 12)
        { value: 160000, size: 1.5 }, // înainte de ascundere
      ],
    });

    // Task 3: Simboluri colorate pe motivul restricției
    const closuresRenderer = new UniqueValueRenderer({
      field: 'reason',
      defaultSymbol: new SimpleLineSymbol({ color: '#6b7280', width: 2 }),
      uniqueValueInfos: [
        {
          value: 'roadworks',
          label: 'Lucrări rutiere',
          symbol: new SimpleLineSymbol({ color: '#f97316', width: 2 }),
        },
        {
          value: 'accident',
          label: 'Accident rutier',
          symbol: new SimpleLineSymbol({ color: '#ef4444', width: 2 }),
        },
        {
          value: 'event',
          label: 'Eveniment / Pietonal',
          symbol: new SimpleLineSymbol({ color: '#8b5cf6', width: 2 }),
        },
        {
          value: 'flood',
          label: 'Inundație / Carosabil blocat',
          symbol: new SimpleLineSymbol({ color: '#0ea5e9', width: 2 }),
        },
      ],
      visualVariables: [dynamicWidth],
    });

    // Task 3: Încărcare strat Closures (ascuns când te depărtezi peste scara 1:160.000)
    const closuresLayer = new FeatureLayer({
      url: environment.arcgis.closuresLayerUrl,
      outFields: ['*'],
      renderer: closuresRenderer,
      minScale: 160000,
    });

    // Task 1: Inițializare hartă și centrare pe București
    const map = new ArcGISMap({
      basemap: 'arcgis/navigation',
      layers: [closuresLayer],
    });

    this.view = new MapView({
      container: this.mapViewEl.nativeElement,
      map,
      center: [26.1025, 44.4268], // București [longitudine, latitudine]
      zoom: 12,
    });
  }

  ngOnDestroy(): void {
    this.view?.destroy();
  }
}