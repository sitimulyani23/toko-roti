CREATE TABLE products(id int PRIMARY KEY, name text NOT NULL, price bigint NOT NULL);
CREATE TABLE customers(id int PRIMARY KEY, name text NOT NULL, region text NOT NULL);
CREATE TABLE accounts(customer_id int PRIMARY KEY REFERENCES customers, balance bigint NOT NULL CHECK (balance>=0));
CREATE TABLE orders(id serial PRIMARY KEY, customer_id int NOT NULL REFERENCES customers, product_id int NOT NULL REFERENCES products, qty int NOT NULL CHECK (qty>0));
CREATE INDEX ON orders(customer_id);
