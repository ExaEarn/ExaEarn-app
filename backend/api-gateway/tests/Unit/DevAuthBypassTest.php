<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Http\Middleware\DevAuthBypass;
use Illuminate\Auth\Middleware\Authenticate;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Mockery;
use Tests\TestCase;

final class DevAuthBypassTest extends TestCase
{
    public function test_production_delegates_to_sanctum_authentication_without_running_the_request(): void
    {
        $this->app->detectEnvironment(static fn (): string => 'production');

        $request = Request::create('/api/private', 'GET');
        $expectedResponse = new Response('unauthenticated', 401);
        $authenticate = Mockery::mock(Authenticate::class);
        $authenticate->shouldReceive('handle')
            ->once()
            ->with($request, Mockery::type(\Closure::class), 'sanctum')
            ->andReturn($expectedResponse);

        $this->app->instance(Authenticate::class, $authenticate);
        $nextCalls = 0;

        $response = (new DevAuthBypass())->handle($request, function () use (&$nextCalls): Response {
            $nextCalls++;

            return new Response('request reached');
        });

        $this->assertSame($expectedResponse, $response);
        $this->assertSame(0, $nextCalls);
    }
}
