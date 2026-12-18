FROM composer:2.8 AS vendor
WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-interaction --no-progress --prefer-dist --classmap-authoritative --no-scripts

FROM docker.io/library/php@sha256:1180fcd9c96923142c08b3bb6b7fac865dbf3c802fc9f42982e5323aedee97a8
RUN set -eux; \
    apk update; \
    apk upgrade --no-cache; \
    apk add --no-cache icu-libs libpq libzip libpng libjpeg-turbo freetype fcgi; \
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
    assert_package_minimum() { package="$1"; minimum="$2"; installed="$(apk info -v | sed -n "s/^${package}-\([0-9].*\)$/\1/p" | head -n 1)"; test -n "$installed"; comparison="$(apk version -t "$installed" "$minimum")"; test "$comparison" = '=' || test "$comparison" = '>'; }; \
    assert_package_minimum busybox 1.37.0-r35; \
    assert_package_minimum busybox-binsh 1.37.0-r35; \
    assert_package_minimum sqlite-libs 3.54.1-r1; \
    if apk info -e ssl_client >/dev/null; then assert_package_minimum ssl_client 1.37.0-r35; fi; \
    rm -f /usr/local/lib/php/extensions/*/pdo_sqlite.so /usr/local/lib/php/extensions/*/sqlite3.so; \
    apk del --no-network .build-deps; \
    rm -rf /var/cache/apk/*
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
