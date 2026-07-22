import { ApiProperty } from '@nestjs/swagger'

export class ErrorResponseDto {
	@ApiProperty({ example: 'Пример сообщения об ошибке' })
	message: string

	@ApiProperty({ example: 'Bad Request' })
	error: string

	@ApiProperty({ example: 400 })
	statusCode: number
}
