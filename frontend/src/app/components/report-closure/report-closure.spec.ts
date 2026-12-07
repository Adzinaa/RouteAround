import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ReportClosure } from './report-closure';

describe('ReportClosure', () => {
  let component: ReportClosure;
  let fixture: ComponentFixture<ReportClosure>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ReportClosure],
    }).compileComponents();

    fixture = TestBed.createComponent(ReportClosure);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
