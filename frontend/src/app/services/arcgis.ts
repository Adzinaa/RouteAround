import { Injectable } from '@angular/core';

import esriConfig from '@arcgis/core/config';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer';

import { environment } from '../../environments/environment';

import Graphic from '@arcgis/core/Graphic';
import Polyline from '@arcgis/core/geometry/Polyline';
import { Report } from '../models/report';

@Injectable({
  providedIn: 'root'
})
export class Arcgis {

  private readonly layer: FeatureLayer;

  constructor() {

    esriConfig.apiKey = environment.arcgis.apiKey;

    this.layer = new FeatureLayer({
      url: environment.arcgis.closuresLayerUrl
    });
  }

  async addClosure(report: Report): Promise<number> {

      await this.layer.load();

      if (!this.layer.capabilities.operations.supportsAdd) {
        throw new Error(
          'Stratul ArcGIS nu permite adăugarea restricțiilor.'
        );
      }

      const geometry = new Polyline({
        paths: report.paths,
        spatialReference: {
          wkid: 4326
        }
      });

      const graphic = new Graphic({
        geometry: geometry,

        attributes: {
          reason: report.reason,
          description: report.description,
          start_date: report.start_date,
          end_date: report.end_date,
          user_id: report.user_id
        }
      });

      const result = await this.layer.applyEdits({
        addFeatures: [graphic]
      });

      const addedFeature = result.addFeatureResults[0];

      if (
        !addedFeature ||
        addedFeature.error ||
        addedFeature.objectId == null
      ) {
        throw new Error(
          addedFeature?.error?.message ||
          'Restricția nu a putut fi adăugată în ArcGIS.'
        );
      }

      return addedFeature.objectId;
    }

  async checkCapabilities(): Promise<void> {

    await this.layer.load();

    console.log(
      'Supports add:',
      this.layer.capabilities.operations.supportsAdd
    );

    console.log(
      'Supports GlobalID:',
      this.layer.capabilities.editing.supportsGlobalId
    );

    console.log(
      'Editing enabled:',
      this.layer.editingEnabled
    );
  }
}