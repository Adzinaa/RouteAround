import { Injectable } from '@angular/core';
import Graphic from '@arcgis/core/Graphic.js';
import Point from '@arcgis/core/geometry/Point.js';
import * as route from '@arcgis/core/rest/route.js';
import RouteParameters from '@arcgis/core/rest/support/RouteParameters.js';
import FeatureSet from '@arcgis/core/rest/support/FeatureSet.js';

// serviciul de rutare arcgis
const ROUTE_URL = 'https://route-api.arcgis.com/arcgis/rest/services/World/Route/NAServer/Route_World';

export interface RezultatTraseu {
  traseu: Graphic;
  km: number;
  minute: number;
}

@Injectable({ providedIn: 'root' })
export class RoutingService {
  // calculeaza traseul dintre punctul de plecare si destinatie
  // bariere = strazile inchise pe care traseul nu are voie sa treaca (t20)
  async calculeazaTraseu(plecare: Point, destinatie: Point, bariere: Graphic[] = []): Promise<RezultatTraseu> {
    const params = new RouteParameters({
      stops: new FeatureSet({
        features: [new Graphic({ geometry: plecare }), new Graphic({ geometry: destinatie })],
      }),
    });
    if (bariere.length > 0) {
      params.polylineBarriers = new FeatureSet({ features: bariere });
    }
    const rezultat = await route.solve(ROUTE_URL, params);
    const traseu = rezultat.routeResults[0]?.route;
    if (!traseu) {
      throw new Error('Nu exista traseu disponibil');
    }
    return {
      traseu,
      km: traseu.attributes.Total_Kilometers,
      minute: traseu.attributes.Total_TravelTime,
    };
  }
}