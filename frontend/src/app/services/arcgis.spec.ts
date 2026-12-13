import { TestBed } from '@angular/core/testing';

import { Arcgis } from './arcgis';

describe('Arcgis', () => {
  let service: Arcgis;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(Arcgis);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
