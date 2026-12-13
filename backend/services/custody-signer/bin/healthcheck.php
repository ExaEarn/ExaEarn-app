<?php

declare(strict_types=1);

use ExaEarn\CustodySigner\CustodySigner;

require_once __DIR__.'/../src/CustodySigner.php';

(new CustodySigner())->health();
