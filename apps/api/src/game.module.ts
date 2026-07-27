import { Module } from '@nestjs/common';
import { GameController } from './presentation/game.controller';
import { HealthController } from './presentation/health.controller';
import { GameService } from './application/game.service';
import { InMemoryGameStore } from './infrastructure/persistence/in-memory-game.store';
import { GeminiDmAdapter } from './infrastructure/gemini/gemini-dm.adapter';

@Module({
  controllers: [GameController, HealthController],
  providers: [GameService, InMemoryGameStore, GeminiDmAdapter],
})
export class GameModule {}
