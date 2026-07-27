import { Injectable } from '@nestjs/common';
import { SessionState } from '../../domain/session';

@Injectable()
export class InMemoryGameStore {
  private readonly sessions = new Map<string, SessionState>();

  save(session: SessionState): void {
    this.sessions.set(session.id, session);
  }

  get(id: string): SessionState | undefined {
    return this.sessions.get(id);
  }

  delete(id: string): void {
    this.sessions.delete(id);
  }
}
