FROM composer:2.8 AS vendor
WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-interaction --no-progress --prefer-dist --classmap-authoritative --no-scripts

FROM serversideup/php:8.3-fpm-alpine3.24@sha256:c51e6bdb653f5392972f5d2642c5d932ec3b6f1b2f391cbfb0c638be38
USER root
RUN apk upgrade --no-cache \
    && docker-php-serversideup-install-php-extensions bcmath gd intl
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
