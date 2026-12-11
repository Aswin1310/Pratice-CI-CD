pipeline {

    agent any

    options {
        skipDefaultCheckout(true)
    }

    environment {
        DOCKERHUB_NAMESPACE = 'aswinsdockerr'
        SSH_KEY = '/var/lib/jenkins/.ssh/id_ed25519'
    }

    stages {

        stage('Checkout') {
            steps {
                checkout scm

                script {
                    env.IMAGE_TAG = sh(
                        script: "git rev-parse --short=12 'HEAD^{tree}'",
                        returnStdout: true
                    ).trim()

                    echo "Docker Image Tag: ${env.IMAGE_TAG}"
                }
            }
        }

        stage('Build Frontend') {
            steps {
                sh '''
                    docker run --rm \
                    -v "$WORKSPACE/frontend:/app" \
                    -w /app \
                    node:22-alpine \
                    sh -c "npm ci && npm run build"
                '''
            }
        }

        stage('Validate Backend') {
            steps {
                sh '''
                    docker run --rm \
                    -v "$WORKSPACE/backend:/app" \
                    -w /app \
                    node:22-alpine \
                    sh -c "npm ci && node --check server.js"
                '''
            }
        }

        stage('Code Quality') {
            steps {
                sh '''
                    docker run --rm \
                    -v "$WORKSPACE/frontend:/app" \
                    -w /app \
                    node:22-alpine \
                    sh -c "npm ci && npm run lint"
                '''
            }
        }

        stage('Build and Push Docker Images') {
            when {
                branch 'develop'
            }

            steps {
                withCredentials([
                    usernamePassword(
                        credentialsId: 'dockerhub-credentials',
                        usernameVariable: 'DOCKER_USER',
                        passwordVariable: 'DOCKER_TOKEN'
                    )
                ]) {
                    sh '''
                        echo "$DOCKER_TOKEN" | docker login \
                        -u "$DOCKER_USER" --password-stdin

                        docker build \
                        -t $DOCKERHUB_NAMESPACE/todo-backend:$IMAGE_TAG \
                        ./backend

                        docker build \
                        -t $DOCKERHUB_NAMESPACE/todo-frontend:$IMAGE_TAG \
                        ./frontend

                        docker push \
                        $DOCKERHUB_NAMESPACE/todo-backend:$IMAGE_TAG

                        docker push \
                        $DOCKERHUB_NAMESPACE/todo-frontend:$IMAGE_TAG

                        docker logout
                    '''
                }
            }
        }

        stage('Verify Existing Docker Images') {
            when {
                branch 'main'
            }

            steps {
                withCredentials([
                    usernamePassword(
                        credentialsId: 'dockerhub-credentials',
                        usernameVariable: 'DOCKER_USER',
                        passwordVariable: 'DOCKER_TOKEN'
                    )
                ]) {
                    sh '''
                        echo "$DOCKER_TOKEN" | docker login \
                        -u "$DOCKER_USER" --password-stdin

                        docker pull \
                        $DOCKERHUB_NAMESPACE/todo-backend:$IMAGE_TAG

                        docker pull \
                        $DOCKERHUB_NAMESPACE/todo-frontend:$IMAGE_TAG

                        docker logout
                    '''
                }
            }
        }

        stage('Deploy to Staging') {
            when {
                branch 'develop'
            }

            steps {
                sh '''
                    scp -i "$SSH_KEY" compose.yaml \
                    deployer@192.168.1.204:/home/deployer/todo-app-staging/

                    ssh -i "$SSH_KEY" deployer@192.168.1.204 "
                        cd /home/deployer/todo-app-staging &&
                        IMAGE_TAG=$IMAGE_TAG APP_PORT=8081 \
                        docker compose -p todo-staging pull &&
                        IMAGE_TAG=$IMAGE_TAG APP_PORT=8081 \
                        docker compose -p todo-staging up -d
                    "
                '''

                sh '''
                    sleep 5

                    curl --retry 10 --retry-delay 3 \
                    --retry-connrefused -fsS \
                    http://192.168.1.204:8081/

                    curl --retry 10 --retry-delay 3 \
                    --retry-connrefused -fsS \
                    http://192.168.1.204:8081/api/todos
                '''
            }
        }

        stage('Production Approval') {
            when {
                branch 'main'
            }

            steps {
                input message: 'Approve deployment to production VM6?',
                      ok: 'Deploy to Production'
            }
        }

        stage('Deploy to Production') {
            when {
                branch 'main'
            }

            steps {
                script {

                    // 1. Capture current production image versions

                    def currentImages = sh(
                        script: '''
                            ssh -i "$SSH_KEY" deployer@192.168.1.205 "
                                docker inspect todo-production-backend-1 --format '{{.Config.Image}}' &&
                                docker inspect todo-production-frontend-1 --format '{{.Config.Image}}'
                            "
                        ''',
                        returnStdout: true
                    ).trim().readLines()

                    if (currentImages.size() != 2) {
                        error('Could not identify both current production images.')
                    }

                    def backendTag = currentImages[0].trim().tokenize(':').last()
                    def frontendTag = currentImages[1].trim().tokenize(':').last()

                    if (backendTag != frontendTag ||
                        backendTag == 'latest' ||
                        backendTag.isEmpty()) {
                        error('Production image versions do not match. Deployment stopped.')
                    }

                    env.PREVIOUS_IMAGE_TAG = backendTag

                    echo "Previous production version: ${env.PREVIOUS_IMAGE_TAG}"
                    echo "New production version: ${env.IMAGE_TAG}"

                    try {

                        // 2. Deploy new production version

                        sh '''
                            scp -i "$SSH_KEY" compose.yaml \
                            deployer@192.168.1.205:/home/deployer/todo-app-production/

                            ssh -i "$SSH_KEY" deployer@192.168.1.205 "
                                cd /home/deployer/todo-app-production &&
                                IMAGE_TAG=$IMAGE_TAG APP_PORT=8082 \
                                docker compose -p todo-production pull &&
                                IMAGE_TAG=$IMAGE_TAG APP_PORT=8082 \
                                docker compose -p todo-production up -d
                            "
                        '''

                        // 3. Verify new production deployment

                        sh '''
                            sleep 5

                            curl --retry 10 --retry-delay 3 \
                            --retry-connrefused -fsS \
                            http://192.168.1.205:8082/

                            curl --retry 10 --retry-delay 3 \
                            --retry-connrefused -fsS \
                            http://192.168.1.205:8082/api/rollback-test-fail
                        '''

                        echo 'Production deployment successful!'

                    } catch (deploymentError) {

                        // 4. New deployment failed: start rollback

                        echo 'Production deployment failed!'
                        echo "Rolling back to ${env.PREVIOUS_IMAGE_TAG}"

                        try {

                            // Use previous images already stored on VM6

                            sh '''
                                ssh -i "$SSH_KEY" deployer@192.168.1.205 "
                                    cd /home/deployer/todo-app-production &&
                                    IMAGE_TAG=$PREVIOUS_IMAGE_TAG APP_PORT=8082 \
                                    docker compose -p todo-production up -d
                                "
                            '''

                            // 5. Verify rollback

                            sh '''
                                sleep 5

                                curl --retry 10 --retry-delay 3 \
                                --retry-connrefused -fsS \
                                http://192.168.1.205:8082/

                                curl --retry 10 --retry-delay 3 \
                                --retry-connrefused -fsS \
                                http://192.168.1.205:8082/api/todos
                            '''

                            echo 'Rollback successful! Previous version restored.'

                        } catch (rollbackError) {

                            echo 'CRITICAL: Automatic rollback also failed!'
                            echo "Rollback error: ${rollbackError}"
                        }

                        // Keep pipeline marked as FAILURE

                        throw deploymentError
                    }
                }
            }
        }
    }
}