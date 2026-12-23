<?php

declare(strict_types=1);

namespace App\Services\Custody;

class MpcSigningProvider extends RemoteSigningProvider
{
    public function providerId(): string
    {
        return 'mpc';
    }
}
