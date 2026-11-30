import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { UserScope } from '@mintit/types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CatalogService } from './catalog.service';
import {
  CategoryResponseDto,
  CreateItemDto,
  ItemListQueryDto,
  ItemResponseDto,
  SaveCategoryDto,
  UpdateItemDto,
} from './dto/catalog.dto';

@ApiTags('admin')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid session cookie' })
@ApiForbiddenResponse({ description: 'Role not allowed' })
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
// Managers can read the catalog; changing it, prices included, is admin-only.
// Routes default to the stricter role unless they open themselves up.
@Roles(UserScope.ADMIN)
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Roles(UserScope.ADMIN, UserScope.MANAGER)
  @Get('categories')
  @ApiOperation({ summary: 'List categories with their item counts' })
  @ApiOkResponse({ type: [CategoryResponseDto] })
  listCategories(): Promise<CategoryResponseDto[]> {
    return this.catalog.listCategories();
  }

  @Post('categories')
  @ApiOperation({ summary: 'Create a category (admin only)' })
  @ApiCreatedResponse({ type: CategoryResponseDto })
  @ApiConflictResponse({ description: 'Name already in use' })
  createCategory(@Body() dto: SaveCategoryDto): Promise<CategoryResponseDto> {
    return this.catalog.createCategory(dto.name);
  }

  @Patch('categories/:id')
  @ApiOperation({ summary: 'Rename a category (admin only)' })
  @ApiOkResponse({ type: CategoryResponseDto })
  @ApiConflictResponse({ description: 'Name already in use' })
  @ApiNotFoundResponse()
  renameCategory(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SaveCategoryDto,
  ): Promise<CategoryResponseDto> {
    return this.catalog.renameCategory(id, dto.name);
  }

  @Delete('categories/:id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete a category (admin only)',
    description: 'Its items are kept and become uncategorized.',
  })
  @ApiNoContentResponse()
  @ApiNotFoundResponse()
  async deleteCategory(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    await this.catalog.deleteCategory(id);
  }

  @Roles(UserScope.ADMIN, UserScope.MANAGER)
  @Get('items')
  @ApiOperation({ summary: 'List items' })
  @ApiOkResponse({ type: [ItemResponseDto] })
  listItems(@Query() query: ItemListQueryDto): Promise<ItemResponseDto[]> {
    return this.catalog.listItems(query);
  }

  @Roles(UserScope.ADMIN, UserScope.MANAGER)
  @Get('items/:id')
  @ApiOperation({ summary: 'Get an item' })
  @ApiOkResponse({ type: ItemResponseDto })
  @ApiNotFoundResponse()
  getItem(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<ItemResponseDto> {
    return this.catalog.getItem(id);
  }

  @Post('items')
  @ApiOperation({ summary: 'Create an item (admin only)' })
  @ApiCreatedResponse({ type: ItemResponseDto })
  @ApiBadRequestResponse({
    description: 'Validation error or unknown category',
  })
  createItem(@Body() dto: CreateItemDto): Promise<ItemResponseDto> {
    return this.catalog.createItem(dto);
  }

  @Patch('items/:id')
  @ApiOperation({ summary: 'Update an item (admin only)' })
  @ApiOkResponse({ type: ItemResponseDto })
  @ApiBadRequestResponse({
    description: 'Validation error or unknown category',
  })
  @ApiNotFoundResponse()
  updateItem(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateItemDto,
  ): Promise<ItemResponseDto> {
    return this.catalog.updateItem(id, dto);
  }

  @Delete('items/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an item (admin only)' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse()
  async deleteItem(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    await this.catalog.deleteItem(id);
  }
}
