export type ClosureReason =
  | 'roadworks'
  | 'event'
  | 'accident'
  | 'flood';

export interface Report {
  user_id: string;
  reason: ClosureReason;
  description: string;
  start_date: number;
  end_date: number;
  paths: number[][][];
}