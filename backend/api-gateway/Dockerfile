FROM composer:2.8 AS vendor
WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-interaction --no-progress --prefer-dist --classmap-authoritative --no-scripts

FROM docker.io/library/php@sha256:8cc9700b362a7bf73b510dfa71cae2dd51aafc5899b2a05f12eda316c48c9a06
RUN apk add --no-cache icu-libs libpq libzip libpng libjpeg-turbo freetype fcgi \
    && apk add --no-cache --virtual .build-deps $PHPIZE_DEPS git icu-dev postgresql-dev libzip-dev libpng-dev libjpeg-turbo-dev freetype-dev \
    && docker-php-ext-configure gd --with-freetype --with-jpeg \
    && docker-php-ext-install bcmath gd intl opcache pcntl pdo_pgsql zip \
    && git clone --depth 1 --branch 6.3.0 https://github.com/phpredis/phpredis.git /tmp/phpredis \
    && test "$(git -C /tmp/phpredis rev-parse HEAD)" = "df4fab2de7fc327c54c94a13af2b9542e4fbd720" \
    && cd /tmp/phpredis \
    && phpize \
    && ./configure --enable-redis \
    && make -j"$(nproc)" \
    && make install \
    && cd / \
    && docker-php-ext-enable redis opcache \
    && rm -rf /tmp/phpredis \
    && apk del .build-deps \
    && apk add --no-cache --upgrade "busybox>=1.38.0-r12" "busybox-binsh>=1.38.0-r12" "ssl_client>=1.38.0-r12" "sqlite-libs>=3.54.1-r1" \
    && rm -f /usr/local/lib/php/extensions/*/pdo_sqlite.so /usr/local/lib/php/extensions/*/sqlite3.so
WORKDIR /app
COPY --from=vendor /usr/bin/composer /usr/bin/composer
COPY --from=vendor /app/vendor vendor
COPY . .
COPY docker/production.ini /usr/local/etc/php/conf.d/zz-production.ini
COPY docker/www.conf /usr/local/etc/php-fpm.d/zz-production.conf
ENV LOG_CHANNEL=stderr
RUN composer dump-autoload --no-dev --classmap-authoritative --no-scripts \
    && mkdir -p storage/logs storage/framework/cache storage/framework/sessions storage/framework/views bootstrap/cache \
    && php artisan package:discover --ansi \
    && chown -R www-data:www-data storage bootstrap/cache
USER root
EXPOSE 9000
STOPSIGNAL SIGTERM
CMD ["php-fpm", "-F"]
