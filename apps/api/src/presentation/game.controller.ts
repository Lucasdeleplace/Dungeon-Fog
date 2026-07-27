import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { PublicGameState } from '@dungeon-fog/shared';
import { GameService } from '../application/game.service';
import { DmDto, ExploreDto, ResolveDto, ShopPurchaseDto } from './dto/game.dto';

@Controller('game')
export class GameController {
  constructor(private readonly game: GameService) {}

  @Post('session')
  async createSession(): Promise<{ state: PublicGameState }> {
    const state = await this.game.createSession();
    return { state };
  }

  @Get(':id')
  getSession(@Param('id') id: string): { state: PublicGameState } {
    return { state: this.game.getSession(id) };
  }

  @Post(':id/explore')
  async explore(
    @Param('id') id: string,
    @Body() body: ExploreDto,
  ): Promise<{ state: PublicGameState }> {
    const state = await this.game.explore(id, body);
    return { state };
  }

  @Post(':id/resolve')
  async resolve(
    @Param('id') id: string,
    @Body() body: ResolveDto,
  ): Promise<{ state: PublicGameState }> {
    const state = await this.game.resolve(
      id,
      body.choice,
      body.riddleChoice,
      body.forkChoice,
      body.bargainChoice,
    );
    return { state };
  }

  @Post(':id/exit')
  async exit(@Param('id') id: string): Promise<{ state: PublicGameState }> {
    const state = await this.game.exitFloor(id);
    return { state };
  }

  @Post(':id/dm')
  async dm(
    @Param('id') id: string,
    @Body() body: DmDto,
  ): Promise<{ state: PublicGameState }> {
    const state = await this.game.dmAction(id, body.kind, body.question);
    return { state };
  }

  @Post(':id/shop')
  async shop(
    @Param('id') id: string,
    @Body() body: ShopPurchaseDto,
  ): Promise<{ state: PublicGameState; message: string }> {
    return this.game.purchase(id, body);
  }
}
