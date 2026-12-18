FROM composer:2.8 AS vendor
WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-interaction --no-progress --prefer-dist --classmap-authoritative --no-scripts

FROM docker.io/library/php@sha256:8cc9700b362a7bf73b510dfa71cae2dd51aafc5899b2a05f12eda316c48c9a06
RUN set -eux; \
    apk update; \
    apk upgrade --no-cache; \
    apk add --no-cache icu-libs libpq libzip libpng libjpeg-turbo freetype fcgi dash grep; \
    apk add --no-cache --virtual .build-deps $PHPIZE_DEPS git icu-dev postgresql-dev libzip-dev libpng-dev libjpeg-turbo-dev freetype-dev; \
    docker-php-ext-configure gd --with-freetype --with-jpeg; \
    docker-php-ext-install bcmath gd intl opcache pcntl pdo_pgsql zip; \
    git clone --depth 1 --branch 6.3.0 https://github.com/phpredis/phpredis.git /tmp/phpredis; \
    test "$(git -C /tmp/phpredis rev-parse HEAD)" = "df4fab2de7fc327c54c94a13af2b9542e4fbd720"; \
    cd /tmp/phpredis; \
    phpize; \
    ./configure --enable-redis; \
    make -j"$(nproc)"; \
    make install; \
    cd /; \
    docker-php-ext-enable redis opcache; \
    rm -rf /tmp/phpredis; \
    rm -f /usr/local/lib/php/extensions/*/pdo_sqlite.so /usr/local/lib/php/extensions/*/sqlite3.so; \
    apk del --no-network .build-deps; \
    rm -rf /var/cache/apk/*; \
    apk del --no-network busybox-binsh ssl_client; \
    /bin/busybox ln -sf /usr/bin/dash /bin/sh; \
    apk del --no-network busybox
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
